use std::path::{Component, Path, PathBuf};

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
