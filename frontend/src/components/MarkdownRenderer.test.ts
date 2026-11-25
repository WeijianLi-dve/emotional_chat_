import { linkCitationMarkers } from '../utils/citationLinks';

test('numeric RAG citations become clickable evidence controls outside code', () => {
  expect(linkCitationMarkers('结论[1]，不是代码。\n```\nresult[2]\n```', 'm-1')).toContain(
    '[1](#rag-citation-m-1-1)'
  );
  expect(linkCitationMarkers('```\nresult[2]\n```', 'm-1')).not.toContain(
    '#rag-citation'
  );

  expect(linkCitationMarkers('另一个证据[2]。', 'm-1')).toBe(
    '另一个证据[2](#rag-citation-m-1-2)。'
  );
});
