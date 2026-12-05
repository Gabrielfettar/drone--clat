import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return { name: 'Drone Éclat', short_name: 'Drone Éclat', start_url: '/', display: 'browser', background_color: '#ffffff', theme_color: '#0A1F37', icons: [{ src: '/icons/site-v2.svg', sizes: 'any', type: 'image/svg+xml' }, { src: '/icons/site-v2-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/site-v2-512.png', sizes: '512x512', type: 'image/png' }] };
}
