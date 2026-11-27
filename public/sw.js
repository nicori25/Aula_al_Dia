self.addEventListener('push', event => {
  if (!event.data) return;
  const { title, id } = event.data.json();
  event.waitUntil(self.registration.showNotification('Aula al Día', {
    body: 'Próxima entrega: ' + title,
    tag: id,
    icon: new URL('icon.svg', self.registration.scope).href,
    data: { workId: id.split(':')[0] },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const destination = new URL(self.registration.scope);
  destination.searchParams.set('trabajo', event.notification.data.workId);
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find(client => client.url.startsWith(self.registration.scope));
    if (!tab) return self.clients.openWindow(destination.href);
    const navigated = await tab.navigate(destination.href);
    return navigated?.focus();
  })());
});
