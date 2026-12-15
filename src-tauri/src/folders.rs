use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

use crate::contracts::RenameFailure;
use crate::names;
use crate::platform;

const SYSTEM_JUNK: [&str; 3] = [".DS_Store", "Thumbs.db", "desktop.ini"];

pub fn is_plain_absolute(path: &Path) -> bool {
    path.is_absolute()
        && path.components().all(|component| {
            matches!(
                component,
                Component::Prefix(_) | Component::RootDir | Component::Normal(_)
            )
        })
}

pub fn normalised(path: &str) -> PathBuf {
    Path::new(path).components().collect()
}

pub fn same_folder(left: &Path, right: &Path) -> bool {
    let key = |path: &Path| {
        names::collision_key(&path.components().collect::<PathBuf>().to_string_lossy())
    };
    key(left) == key(right)
}

pub fn changes_folder(from: &str, to: &str) -> bool {
    Path::new(from).parent() != Path::new(to).parent()
}

pub fn is_system_junk(path: &Path) -> bool {
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_default();
    SYSTEM_JUNK
        .iter()
        .any(|junk| junk.eq_ignore_ascii_case(&name))
}

pub fn missing_folders(folder: &Path, may_create: impl Fn(&Path) -> bool) -> Option<Vec<PathBuf>> {
    let mut missing = Vec::new();
    for ancestor in folder.ancestors() {
        if platform::path_present(ancestor) {
            missing.reverse();
            return Some(missing);
        }
        if !may_create(ancestor) {
            return None;
        }
        missing.push(ancestor.to_path_buf());
    }
    None
}

pub fn create_folder(folder: &Path) -> Result<bool, RenameFailure> {
    match fs::create_dir(folder) {
        Ok(()) => Ok(true),
        Err(error)
            if error.kind() == io::ErrorKind::AlreadyExists
                && platform::directory_present(folder) =>
        {
            Ok(false)
        }
        Err(error) => Err(folder_failure(&error)),
    }
}

fn folder_failure(error: &io::Error) -> RenameFailure {
    match error.kind() {
        io::ErrorKind::AlreadyExists => RenameFailure::TargetExists,
        io::ErrorKind::PermissionDenied => RenameFailure::PermissionDenied,
        io::ErrorKind::ReadOnlyFilesystem => RenameFailure::ReadOnlyVolume,
        _ => RenameFailure::Other {
            message: error.to_string(),
            os_code: error.raw_os_error(),
        },
    }
}

pub fn may_remove(folder: &Path) -> bool {
    let Some(parent) = folder.parent() else {
        return false;
    };
    let is_home = |path: &Path| std::env::home_dir().is_some_and(|home| same_folder(&home, path));
    let is_mount_point = platform::volume_info(folder)
        .is_ok_and(|volume| same_folder(Path::new(&volume.mount_point), folder));
    !is_home(folder)
        && !is_home(parent)
        && !is_mount_point
        && !platform::is_customised_folder(folder)
        && junk_inside(folder).is_some()
}

pub fn remove_emptied(folder: &Path) -> io::Result<()> {
    let junk = junk_inside(folder).ok_or(io::ErrorKind::DirectoryNotEmpty)?;
    for path in junk {
        fs::remove_file(path)?;
    }
    fs::remove_dir(folder)
}

fn junk_inside(folder: &Path) -> Option<Vec<PathBuf>> {
    let mut junk = Vec::new();
    for entry in fs::read_dir(folder).ok()? {
        let entry = entry.ok()?;
        let is_file = entry.file_type().ok()?.is_file();
        if !is_file || !is_system_junk(&entry.path()) {
            return None;
        }
        junk.push(entry.path());
    }
    Some(junk)
}
