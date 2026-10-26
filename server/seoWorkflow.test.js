import test from "node:test";
import assert from "node:assert/strict";
import { updateMetadata } from "./seoWorkflow.js";

test("adds a homepage description without changing the component", () => {
  const source = 'export const metadata: Metadata = {\n  title: "CrypGo",\n};\nexport default function Home() { return <main />; }';
  const result = updateMetadata(source, "Buy and Sell Cryptocurrency | CrypGo", "Explore CrypGo's crypto platform for buying and selling cryptocurrency.");
  assert.match(result, /title: "Buy and Sell Cryptocurrency \| CrypGo"/);
  assert.match(result, /description: "Explore CrypGo's crypto platform/);
  assert.match(result, /export default function Home\(\) \{ return <main \/>; \}/);
});

test("replaces a multiline description and retains other metadata", () => {
  const source = 'export const metadata: Metadata = {\n  title: "Old title",\n  description:\n    "Old description",\n  robots: "index,follow",\n};';
  const result = updateMetadata(source, "New title for the homepage", "A new description describing the homepage and its purpose clearly.");
  assert.match(result, /description: "A new description/);
  assert.doesNotMatch(result, /Old description/);
  assert.match(result, /robots: "index,follow"/);
});

test("rejects unfamiliar metadata layouts instead of modifying another part of the file", () => {
  assert.throws(() => updateMetadata('export const metadata = { title: "Old" };', "New title", "New description"), /metadata block not found/);
});
