self.addEventListener('push', event => {
  if (!event.data) return;
  const { title, id } = event.data.json();
  event.waitUntil(self.registration.showNotification('Aula al Día', {
    body: 'Próxima entrega: ' + title,
    tag: id,
    icon: '/icon.svg',
    data: { workId: id.split(':')[0] },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const destination = '/?trabajo=' + encodeURIComponent(event.notification.data.workId);
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!tabs.length) return self.clients.openWindow(destination);
    await tabs[0].navigate(destination);
    return tabs[0].focus();
  })());
});
