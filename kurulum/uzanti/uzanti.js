// Şimşek VS Code eklentisi: yazarken hata gösterir, F5 ile çalıştırır.
const vscode = require('vscode'), path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');

function nodeBul() { // PATH'te Node varsa onu, yoksa VS Code'un kendi motorunu kullan
  const ad = process.platform === 'win32' ? 'node.exe' : 'node';
  for (const d of (process.env.PATH || '').split(path.delimiter)) { const p = path.join(d, ad); if (d && fs.existsSync(p)) return { exe: p, env: {} }; }
  return { exe: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } };
}

// VS Code yeni açıldığında ilk görev bazen hiç başlamıyor (işlem numarası gelmiyor); yalnızca o durumda yeniden dene
function baslat(is, hak) {
  let basladi = false; const bizim = e => e.execution.task.source === 'Şimşek';
  const a = vscode.tasks.onDidStartTaskProcess(e => { if (bizim(e) && e.processId !== undefined) basladi = true; });
  const b = vscode.tasks.onDidEndTaskProcess(e => { if (!bizim(e)) return; a.dispose(); b.dispose(); if (!basladi && e.exitCode === undefined && hak > 0) setTimeout(() => baslat(is, hak - 1), 200); });
  return vscode.tasks.executeTask(is);
}

async function activate(ctx) {
  const kok = path.join(ctx.extensionPath, 'derleyici'), hatalar = vscode.languages.createDiagnosticCollection('simsek'), sayac = new Map();
  const { compile } = await import(pathToFileURL(path.join(kok, 'src', 'index.mjs')).href);

  const oku = p => { const a = vscode.workspace.textDocuments.find(d => d.uri.fsPath === p); return a ? a.getText() : fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
  const denetle = doc => {
    if (doc.languageId !== 'simsek') return;
    hatalar.delete(doc.uri);
    const dosya = doc.uri.fsPath, module = (p, dir) => { const id = path.resolve(dir, p), src = oku(id); return src === null ? null : { id, dir: path.dirname(id), src }; };
    try { compile(doc.getText(), { id: dosya, dir: path.dirname(dosya), module }); }
    catch (e) {
      const baska = e.file && e.file.id !== dosya, s = baska ? 0 : Math.min(Math.max((e.line || 1) - 1, 0), doc.lineCount - 1), l = doc.lineAt(s);
      const bas = Math.min(e.col > 1 ? e.col - 1 : l.firstNonWhitespaceCharacterIndex, l.text.length), k = doc.getWordRangeAtPosition(new vscode.Position(s, bas));
      const yer = k && k.start.character === bas && e.col > 1 ? k : new vscode.Range(s, bas, s, l.range.end.character), h = new vscode.Diagnostic(yer, baska ? `${path.basename(e.file.id)}, satır ${e.line}: ${e.message}` : e.message, vscode.DiagnosticSeverity.Error);
      h.source = 'Şimşek'; hatalar.set(doc.uri, [h]);
    }
  };
  const birazdan = doc => { const k = doc.uri.toString(); clearTimeout(sayac.get(k)); sayac.set(k, setTimeout(() => { sayac.delete(k); if (!doc.isClosed) denetle(doc); }, 300)); };

  ctx.subscriptions.push(hatalar,
    vscode.workspace.onDidOpenTextDocument(denetle), vscode.workspace.onDidChangeTextDocument(e => birazdan(e.document)), vscode.workspace.onDidCloseTextDocument(d => hatalar.delete(d.uri)),
    vscode.commands.registerCommand('simsek.calistir', async () => {
      const doc = vscode.window.activeTextEditor?.document; if (!doc || doc.languageId !== 'simsek') return;
      if (!vscode.workspace.isTrusted) { vscode.window.showWarningMessage('Şimşek: kodu çalıştırmak için bu klasöre güvenmen gerekiyor.'); return; }
      if (doc.isUntitled ? !(await vscode.commands.executeCommand('workbench.action.files.saveAs')) && doc.isUntitled : !(await doc.save())) return;
      const dosya = (vscode.window.activeTextEditor?.document || doc).uri.fsPath, n = nodeBul();
      const is = new vscode.Task({ type: 'process' }, vscode.TaskScope.Global, 'Çalıştır', 'Şimşek', new vscode.ProcessExecution(n.exe, [path.join(kok, 'simsek.mjs'), dosya], { cwd: path.dirname(dosya), env: n.env }));
      is.presentationOptions = { reveal: vscode.TaskRevealKind.Always, panel: vscode.TaskPanelKind.Shared, clear: true, echo: false, showReuseMessage: false };
      return baslat(is, 2);
    }));
  vscode.workspace.textDocuments.forEach(denetle);
}
module.exports = { activate, deactivate() {} };
