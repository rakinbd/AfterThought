(() => {
  'use strict';

  document.addEventListener('click', (event) => {
    const skipLink = event.target instanceof Element ? event.target.closest('.skip-link') : null;
    if (skipLink) {
      event.preventDefault();
      const target = document.querySelector(skipLink.getAttribute('href'));
      if (target) {
        target.focus();
        target.scrollIntoView({ block: 'start' });
      }
    }
  });
})();
