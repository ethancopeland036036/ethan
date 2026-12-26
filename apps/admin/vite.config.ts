import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode, command }) => {
  const url = loadEnv(mode, '.', 'VITE_').VITE_SUPABASE_URL ?? '';
  const csp = `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: https: ${url}; media-src blob: https: ${url}; connect-src ${url}; base-uri 'none'; form-action 'none'`;
  return {
    plugins: [{
      name: 'csp',
      transformIndexHtml: (html) => (command === 'build' ? html.replace('<!--csp-->', `<meta http-equiv="Content-Security-Policy" content="${csp}">`) : html),
    }],
  };
});
