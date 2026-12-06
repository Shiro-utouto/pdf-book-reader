import { toast } from './pop';

type FileType = { description: string; accept: Record<string, string[]> };

/** ファイルを保存する。Chrome/Edge は保存ダイアログ、それ以外（iPad の Safari など）は普通のダウンロード */
export async function saveFile(name: string, blob: Blob, type: FileType) {
  const w = window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle> };
  if (w.showSaveFilePicker && window.self === window.top) {
    try {
      const h = await w.showSaveFilePicker({ suggestedName: name, types: [type] });
      const ws = await h.createWritable();
      await ws.write(blob);
      await ws.close();
      toast('書き出しました');
      return;
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
      // 使えなければ下の方法で
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('書き出しました');
}
