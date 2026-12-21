// node server.test.mjs: confere o markdown escapado e o diff montado em volta do trecho editado
import assert from 'node:assert/strict';
import { md, linhasEdicao } from './server.mjs';
assert.equal(md('**oi** `x<y>`'), '<p><b>oi</b> <code>x&lt;y&gt;</code></p>');
assert.equal(md('- a\n- b'), '<ul><li>a</li><li>b</li></ul>');
assert.equal(md('```\n<b>\n```'), '<pre>&lt;b&gt;</pre>');
const l = linhasEdicao('a\nB\nc', 'b', 'B');
assert.deepEqual(l.map((x) => x.tipo + x.txt), ['ctxa', 'delb', 'addB', 'ctxc']);
assert.deepEqual(linhasEdicao(null, 'x', 'y').map((x) => x.tipo), ['del', 'add']);
console.log('ok');
import { saidaDe } from './server.mjs';
assert.deepEqual(saidaDe([{ type: 'text', text: 'a\r\nb\n' }]), ['a', 'b']);
assert.equal(saidaDe('x\n'.repeat(200)).at(-1), '… mais 80 linhas');
console.log('ok terminal');
// tabela markdown vira <table>, sem a linha de traços; números de linha reais no diff
assert.equal(md('| a | b |\n|---|---|\n| 1 | **2** |'), '<div class="tabela"><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td><b>2</b></td></tr></tbody></table></div>');
assert.deepEqual(linhasEdicao('x\ny\nB\nz', 'b', 'B').map((l) => l.n ?? '-'), [1, 2, '-', 3, 4]);
console.log('ok tabela');
