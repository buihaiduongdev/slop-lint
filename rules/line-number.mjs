export function lineNumber(content, index) {
  return content.slice(0, index).split('\n').length;
}

export function maskComments(content) {
  return content.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/[^\n]*/gm, (match) =>
    match.replace(/[^\n]/g, ' '),
  );
}
