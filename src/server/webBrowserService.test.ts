import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractReadablePageFromHtml,
  normalizeExternalUrlInput,
  parseDuckDuckGoHtmlResults,
} from './webBrowserService.ts';

test('normalizeExternalUrlInput adds https scheme to bare domains and keeps valid URLs', () => {
  assert.equal(normalizeExternalUrlInput('react.dev/learn'), 'https://react.dev/learn');
  assert.equal(normalizeExternalUrlInput('https://github.com/facebook/react'), 'https://github.com/facebook/react');
  assert.equal(normalizeExternalUrlInput('http://localhost:3000'), 'http://localhost:3000');
});

test('extractReadablePageFromHtml strips scripts/styles, decodes text, and filters safe links', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Docs &amp; Guides</title>
        <style>.hidden { display: none; }</style>
        <script>alert("xss");</script>
      </head>
      <body>
        <h1>Hello &quot;World&quot;</h1>
        <p>First paragraph with <a href="/docs/start">Getting Started</a>.</p>
        <p>Internal link <a href="http://127.0.0.1:8080/admin">Local Admin</a>.</p>
        <p>JS link <a href="javascript:alert(1)">Bad</a>.</p>
        <p>External <a href="https://github.com/microsoft/TypeScript">TypeScript</a></p>
      </body>
    </html>
  `;

  const parsed = extractReadablePageFromHtml(html, 'https://react.dev/reference');
  assert.equal(parsed.title, 'Docs & Guides');
  assert.equal(parsed.textContent.includes('alert("xss")'), false);
  assert.equal(parsed.textContent.includes('.hidden'), false);
  assert.equal(parsed.textContent.includes('Hello "World"'), true);
  assert.equal(parsed.textContent.includes('First paragraph with Getting Started .'), true);

  assert.deepEqual(
    parsed.links.map((l) => l.url),
    ['https://react.dev/docs/start', 'https://github.com/microsoft/TypeScript']
  );
});

test('parseDuckDuckGoHtmlResults unwraps uddg redirect links safely and skips localhost', () => {
  const html = `
    <div class="result">
      <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fnodejs.org%2Fen">Node.js Official</a>
      <a class="result__snippet">JavaScript runtime built on Chrome V8.</a>
    </div>
    <div class="result">
      <a class="result__a" href="//duckduckgo.com/l/?uddg=http%3A%2F%2F127.0.0.1%2Fsecret">Localhost Trap</a>
      <a class="result__snippet">Should be filtered out.</a>
    </div>
  `;

  const results = parseDuckDuckGoHtmlResults(html);
  assert.equal(results.length, 1);
  assert.equal(results[0].url, 'https://nodejs.org/en');
  assert.equal(results[0].title, 'Node.js Official');
  assert.equal(results[0].snippet, 'JavaScript runtime built on Chrome V8.');
});
