import Markdown, {type Components} from 'react-markdown';

const allowedElements = [
  'h1',
  'h2',
  'h3',
  'h4',
  'p',
  'ul',
  'ol',
  'li',
  'strong',
  'em',
  'code',
  'pre',
  'blockquote',
  'hr',
  'br',
];

const headingClassName = 'mt-4 text-sm font-semibold first:mt-0';

const components: Components = {
  h1: ({children}) => <h3 className={headingClassName}>{children}</h3>,
  h2: ({children}) => <h3 className={headingClassName}>{children}</h3>,
  h3: ({children}) => <h3 className={headingClassName}>{children}</h3>,
  h4: ({children}) => <h4 className={headingClassName}>{children}</h4>,
  p: ({children}) => <p className="mt-2 first:mt-0">{children}</p>,
  ul: ({children}) => (
    <ul className="mt-2 list-disc space-y-1 pl-5 first:mt-0">{children}</ul>
  ),
  ol: ({children}) => (
    <ol className="mt-2 list-decimal space-y-1 pl-5 first:mt-0">{children}</ol>
  ),
  strong: ({children}) => <strong className="font-semibold">{children}</strong>,
  code: ({children}) => (
    <code className="rounded bg-muted px-1 font-mono text-xs">{children}</code>
  ),
  pre: ({children}) => (
    <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-2 first:mt-0">
      {children}
    </pre>
  ),
  blockquote: ({children}) => (
    <blockquote className="mt-2 border-l-2 pl-3 text-muted-foreground first:mt-0">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-3" />,
};

export function ReleaseNotes({markdown}: {markdown: string}) {
  return (
    <div className="text-sm">
      <Markdown
        allowedElements={allowedElements}
        unwrapDisallowed
        skipHtml
        components={components}>
        {markdown}
      </Markdown>
    </div>
  );
}
