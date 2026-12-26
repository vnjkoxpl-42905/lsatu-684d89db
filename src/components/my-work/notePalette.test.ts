import { expect, it } from 'vitest';
import { neutralNotePalette } from './notePalette';

it('updates known lesson surfaces without editing scripts, prose or semantic colours', () => {
  const body = '<p>#FBF8F1</p><script>const css = "<style>body{background:#fbf8f1}</style>"</script>';
  const source = '<style>:root{--cream:#FBF8F1;--gold:#E8D08B}</style>' + body;
  const updated = neutralNotePalette(source);
  expect(updated).toBe('<style>:root{--cream:#fafafa;--gold:#E8D08B}</style>' + body);
  expect(neutralNotePalette(updated)).toBe(updated);
});
