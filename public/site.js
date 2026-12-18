'use strict';

const toggle = document.querySelector('.menu-toggle');
const navigation = document.querySelector('#navigation');
if (toggle && navigation) {
  toggle.addEventListener('click', () => {
    const expanded = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!expanded));
    toggle.setAttribute('aria-label', expanded ? 'Open navigation' : 'Close navigation');
    navigation.classList.toggle('open', !expanded);
  });
  navigation.addEventListener('click', (event) => {
    if (event.target.closest('a')) {
      navigation.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Open navigation');
    }
  });
}

document.querySelectorAll('.editor-form').forEach((form) => {
  const amazonUrl = form.querySelector('[name="amazon_url"]');
  const linkType = form.querySelector('[name="link_type"]');
  if (amazonUrl && linkType) {
    amazonUrl.addEventListener('input', () => {
      if (amazonUrl.value.trim() && linkType.value === 'none') linkType.value = 'affiliate';
    });
  }
});