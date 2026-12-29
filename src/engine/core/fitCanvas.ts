/** Scale the canvas to fit the window (letterboxed, centred). Portrait-first. `height` may be a function: a game that adapts to the shape of the screen. */
export function fitCanvas(app: { canvas: HTMLCanvasElement }, width: number, height: number | (() => number)): void {
  const canvas = app.canvas;
  const apply = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const tall = typeof height === 'function' ? height() : height;
    const scale = Math.min(w / width, h / tall);
    canvas.style.width = `${width * scale}px`;
    canvas.style.height = `${tall * scale}px`;
    canvas.style.position = 'absolute';
    canvas.style.left = `${(w - width * scale) / 2}px`;
    canvas.style.top = `${(h - tall * scale) / 2}px`;
  };
  apply();
  window.addEventListener('resize', apply);
}

/** Back to the lobby, keeping other query params (e.g. ?lang=). */
export function goToLobby(): void {
  const params = new URLSearchParams(window.location.search);
  params.delete('game');
  const q = params.toString();
  window.location.search = q ? `?${q}` : '';
}
