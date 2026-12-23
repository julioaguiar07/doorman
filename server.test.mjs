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

// placar do dia: conta só o que tem horário de hoje; arquivo repetido conta uma vez
import { linha, novaSessao } from './server.mjs';
{
  const s = novaSessao('t'), agora = new Date().toISOString(), ontem = new Date(Date.now() - 86_400_000 * 2).toISOString();
  linha(s, { type: 'user', timestamp: agora, message: { content: 'faz o relatório' } });
  linha(s, { type: 'user', timestamp: ontem, message: { content: 'pedido antigo' } });
  linha(s, { type: 'assistant', timestamp: agora, message: { content: [{ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'ls' } }, { type: 'tool_use', id: 'b', name: 'Write', input: { file_path: 'C:/x/a.txt', content: 'oi' } }, { type: 'tool_use', id: 'c', name: 'Edit', input: { file_path: 'C:/x/a.txt', old_string: 'oi', new_string: 'olá' } }] } });
  assert.equal(s.hoje.pedidos, 1); assert.equal(s.hoje.comandos, 1); assert.equal(s.hoje.arquivos.size, 1);
  console.log('ok placar');
}

// subagente: em segundo plano continua "trabalhando" depois do tool_result; os passos dele viram o mini chat
import { linhaSub } from './server.mjs';
{
  const s = novaSessao('t'), t = new Date().toISOString();
  linha(s, { type: 'assistant', timestamp: t, message: { content: [{ type: 'tool_use', id: 'g', name: 'Agent', input: { subagent_type: 'revisor-codigo', description: 'revisar o diff' } }] } });
  linha(s, { type: 'user', timestamp: t, toolUseResult: { isAsync: true }, message: { content: [{ type: 'tool_result', tool_use_id: 'g', content: 'launched' }] } });
  const sub = s.fio.find((m) => m.t === 'sub');
  assert.equal(sub.ativo, true); assert.equal(s.subs.get('g').m, sub);
  linhaSub(sub, { type: 'assistant', message: { content: [{ type: 'text', text: 'Vou ler.' }, { type: 'tool_use', name: 'Read', input: { file_path: 'C:/x/fila.ts' } }, { type: 'tool_use', name: 'TodoWrite', input: {} }] } });
  assert.deepEqual(sub.passos.map((p) => p.t === 'passo' ? `${p.verbo} ${p.alvo}` : p.v), ['<p>Vou ler.</p>', 'Leu fila.ts']);
  linha(s, { type: 'assistant', timestamp: t, message: { content: [{ type: 'tool_use', id: 'h', name: 'Agent', input: { subagent_type: 'Explore' } }] } });
  linha(s, { type: 'user', timestamp: t, message: { content: [{ type: 'tool_result', tool_use_id: 'h', content: 'pronto' }] } });
  assert.equal(s.fio.filter((m) => m.t === 'sub')[1].ativo, false);
  console.log('ok subagente');
}
