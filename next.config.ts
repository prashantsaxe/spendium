import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfjs-dist stays in Node's native module graph: Turbopack bundling breaks
  // its dynamic worker import and statically rewrites require.resolve() calls
  // (returning module ids instead of filesystem paths).
  serverExternalPackages: ["pdfjs-dist"],
  // pdf.js reads its character maps and standard fonts from disk at runtime,
  // so the tracer can't see them: ship them with the upload function.
  // Without cmaps, statements using CID fonts extract as empty or garbled text.
  // Only pnpm's real package folder: going through the node_modules/pdfjs-dist
  // symlink adds the same files under a symlinked directory, which Vercel
  // rejects as an invalid function package.
  outputFileTracingIncludes: {
    "/api/upload": [
      "./node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/{cmaps,standard_fonts}/**/*",
      // pdf-extract finds those folders via require.resolve('pdfjs-dist/package.json'),
      // which the tracer can't see either.
      "./node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/package.json",
    ],
  },
};

export default nextConfig;
