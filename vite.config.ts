import { defineConfig } from 'vite';

export default defineConfig({
  // The hand tracking worker loads MediaPipe's engine as an ES module.
  worker: { format: 'es' },
  // Prepare MediaPipe when the dev server starts; otherwise the first camera click reloads the page.
  optimizeDeps: { include: ['@mediapipe/tasks-vision'] },
});
