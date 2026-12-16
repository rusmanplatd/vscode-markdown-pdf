import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import markdownIt from 'markdown-it';
import { markdownItFootnotes } from '../../src/markdown-it-footnotes';
import { installSanitizeRules } from '../../src/markdown-it-sanitize';

describe('markdownItFootnotes', () => {
  it('renders reference and multi-line footnotes in endnote mode', () => {
    const md = markdownIt();
    md.use(markdownItFootnotes, { mode: 'endnote' });

    const html = md.render([
      'First claim[^1] and inline^[Quick note].',
      '',
      '[^1]: Supporting line one.',
      '    Continued line two.',
    ].join('\n'));

    assert.match(html, /<sup class="footnote-ref"><a href="#fn-1" id="fnref-1">\[1\]<\/a><\/sup>/);
    assert.match(html, /<sup class="footnote-ref"><a href="#fn-2" id="fnref-2">\[2\]<\/a><\/sup>/);
    assert.match(html, /<section class="footnotes">/);
    assert.match(html, /<li id="fn-1" class="footnote-item"><p>Supporting line one\.\s*Continued line two\. <a href="#fnref-1" class="footnote-backref">&#8617;<\/a><\/p><\/li>/);
    assert.match(html, /<li id="fn-2" class="footnote-item"><p>Quick note/);
  });

  it('renders inline <span class="footnote"> and omits endnote section in paged mode', () => {
    const md = markdownIt();
    md.use(markdownItFootnotes, { mode: 'paged' });

    const html = md.render('Claim[^note].\n\n[^note]: Page-bottom **note**.');
    assert.match(html, /<span class="footnote" data-footnote-label="note">Page-bottom <strong>note<\/strong>\.<\/span>/);
    assert.doesNotMatch(html, /<section class="footnotes">/);
  });

  it('works cleanly under GFM sanitization without warnings', () => {
    const md = markdownIt({ html: true });
    const report = { removedElements: [] as string[], strippedAttributes: [] as string[] };
    installSanitizeRules(md, 'gfm', report);
    md.use(markdownItFootnotes, { mode: 'endnote' });

    const html = md.render('Text[^a].\n\n[^a]: Safe note.');
    assert.equal(report.removedElements.length, 0);
    assert.equal(report.strippedAttributes.length, 0);
    assert.match(html, /<section class="footnotes">/);
  });
});
