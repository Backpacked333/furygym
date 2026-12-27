import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Archivo with its width axis (SIL Open Font License, see src/fonts/LICENSE).
const archivo = localFont({
  src: "../fonts/archivo.woff2",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  variable: "--font-archivo",
});
const archivoBlack = localFont({
  src: "../fonts/archivo-black-italic.woff2",
  weight: "900",
  style: "italic",
  declarations: [{ prop: "font-stretch", value: "100% 125%" }],
  variable: "--font-archivo-black",
  // Only the wordmark and track names use it.
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: { default: "Fury Co. Athletics", template: "%s · Fury Co. Athletics" },
  description: "Training, classes and programs from Fury Co. Athletics.",
};

export const viewport: Viewport = { themeColor: "#0a0909", viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full ${archivo.variable} ${archivoBlack.variable}`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
