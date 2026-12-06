import { registerSW } from 'virtual:pwa-register';
import { $ } from './util';
import { toast } from './ui/pop';
import { openBlob } from './features/shelf';

/* ---------- アプリとしてのインストール・オフライン・ファイルから開く ---------- */

type BeforeInstall = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type LaunchParams = { files: FileSystemFileHandle[] };

export function initPwa() {
  // Service Worker：アプリ本体・pdf.js・文字認識の辞書をキャッシュしてオフラインで動かす
  if ('serviceWorker' in navigator && !import.meta.env.DEV) {
    const update = registerSW({
      onNeedRefresh() {
        toast('新しい版があります。開き直すと更新されます', () => update(true));
        $('#toastB').textContent = '今すぐ更新';
      },
      onOfflineReady() {
        toast('オフラインでも使えるようになりました');
      },
    });
  }

  // Chrome / Edge：インストールボタン
  let deferred: BeforeInstall | null = null;
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstall;
    $('#bInstall').hidden = false;
  });
  $('#bInstall').onclick = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => null);
    deferred = null;
    $('#bInstall').hidden = true;
  };
  addEventListener('appinstalled', () => ($('#bInstall').hidden = true));

  // インストールしたアプリで PDF をダブルクリックして開いたとき（Windows の Chrome / Edge）
  const lq = (window as unknown as { launchQueue?: { setConsumer: (f: (p: LaunchParams) => void) => void } }).launchQueue;
  lq?.setConsumer(async (params) => {
    const h = params.files?.[0];
    if (!h) return;
    const f = await h.getFile();
    openBlob(f, f.name);
  });
}
