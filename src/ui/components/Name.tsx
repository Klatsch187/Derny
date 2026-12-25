import { Fragment } from 'preact';

/** A title that breaks between words only, and rather before "3 x 9" than inside it. */
export function Name({ children }: { children: string }) {
  const m = children.match(/^(.+?)\s+(\d+ x \d+.*)$/);
  const chunks = m ? [m[1]!, m[2]!] : children.split(' ');
  return (
    <>
      {chunks.map((c, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span style={c.length < 15 ? { whiteSpace: 'nowrap' } : undefined}>{c}</span>
        </Fragment>
      ))}
    </>
  );
}
