import './style.css';
import { loadAssets } from './ui/assets';
import { App } from './ui/app';

async function main(): Promise<void> {
  const root = document.querySelector<HTMLDivElement>('#app');
  if (!root) throw new Error('#app missing');

  root.innerHTML = `<div class="loading" data-testid="loading">Loading Epoch II…</div>`;

  try {
    const assets = await loadAssets();
    const app = new App(root, assets);
    app.start();
  } catch (err) {
    console.error(err);
    root.innerHTML = `<div class="loading error">Failed to load assets. ${String(err)}</div>`;
  }
}

main();
