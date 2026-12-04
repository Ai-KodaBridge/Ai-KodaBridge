import Prism from 'prismjs';

const globalScope = globalThis as typeof globalThis & { Prism?: typeof Prism };
if (!globalScope.Prism) {
  globalScope.Prism = Prism;
}
Prism.manual = true;

export default Prism;
