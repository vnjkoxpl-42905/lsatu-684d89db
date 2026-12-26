// Old lesson files own their CSS, including inside the sandbox. Only adapt
// known paper/ink literals in style declarations. Keep markup, exercises,
// authored semantic colours and script source intact.
const palette: Record<string, string> = {
  '#fbf8f1': '#fafafa', '#e7e0d2': '#dfe2e4', '#1c1917': '#191c1e',
  '#44403c': '#41464a', '#78716c': '#60666a', '#6f6a63': '#5b6064',
  '#ece4d4': '#f5f6f7', '#f4f4f1': '#f5f6f7', '#f6f1e6': '#ffffff',
  '#fdfbf6': '#ffffff', '#efe8d9': '#edeff1', '#f2f2ef': '#edeff1',
  '#cfc3ab': '#cbd0d4', '#d9d9d4': '#d6dade', '#dcd2bf': '#dee2e5',
  '#e3e3df': '#e1e4e6', '#fbfaf8': '#fafafa', '#f3f2ef': '#f0f2f3',
  '#e4e1dc': '#e1e4e6',
  '#fffdf8': '#ffffff', '#fbf8f3': '#fafafa', '#eceae4': '#eaedef',
  '#fefcf7': '#ffffff', '#f5f1ec': '#f2f4f5', '#fdf8f3': '#fafafa',
  '#f8f5ee': '#f5f6f7', '#f4f1ea': '#f1f3f4', '#fbf6f0': '#f8f9fa',
  '#faf5eb': '#f5f7f8', '#efe4d3': '#e6eaed', '#fffdf7': '#ffffff',
  '#eee6d9': '#e8ebed', '#f8f4eb': '#f5f6f7', '#eee1ce': '#e4e7eb',
  '#eeebe2': '#eeeff0', '#f0e7d9': '#e9edef', '#ede2d2': '#e4e8eb',
  '#eee7da': '#e8eaec', '#f8f5ed': '#f5f6f7', '#f4eadb': '#edeff1',
};

export function neutralNotePalette(html: string): string {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi,
    (block, css?: string) => {
      if (!css) return block;
      const adapted = css.replace(/#[\da-f]{6}\b/gi, (color) => palette[color.toLowerCase()] ?? color);
      return block.replace(css, () => adapted);
    });
}
