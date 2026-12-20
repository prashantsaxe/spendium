'use client';

/** Last-resort boundary for errors in the root layout itself. It replaces the
 * layout, so it brings its own <html>/<body> and inline styles. */
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: '#0d1513',
          color: '#e8efec',
          fontFamily: 'system-ui, sans-serif',
          textAlign: 'center',
        }}
      >
        <div>
          <h1 style={{ fontSize: 24 }}>Something went wrong</h1>
          <p style={{ opacity: 0.7 }}>Please try again in a moment.</p>
          <button
            onClick={() => retry()}
            style={{ padding: '8px 16px', borderRadius: 6, cursor: 'pointer' }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
