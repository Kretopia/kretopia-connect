// Stand-ins for @react-email/components, for local sample files only (scripts/segment-emails-dry-run.ts): the same tags with the same inline styles, so a
// sample looks close to the email. The real package runs in the edge function.
import * as React from "react";
type P = { children?: React.ReactNode; style?: React.CSSProperties; href?: string } & Record<string, unknown>;
export const Html = ({ children }: P) => <>{children}</>;
export const Head = (_: P) => null;
export const Body = ({ children, style }: P) => <div style={style}>{children}</div>;
export const Container = Body;
export const Preview = ({ children }: P) => <div style={{ display: "none" }}>{children}</div>;
export const Heading = ({ children, style }: P) => <h1 style={style}>{children}</h1>;
export const Text = ({ children, style }: P) => <p style={style}>{children}</p>;
export const Link = ({ children, style, href }: P) => <a href={href} style={style}>{children}</a>;
export const Button = Link;
export const Img = ({ children: _c, ...p }: P) => <img {...p} />;
