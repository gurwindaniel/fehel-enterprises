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
  const imageOptions = form.querySelectorAll('[name="image_source"]');
  const imagePanels = form.querySelectorAll('[data-image-source]');
  function updateImageOptions() {
    const selected = form.querySelector('[name="image_source"]:checked')?.value;
    imagePanels.forEach((panel) => {
      const active = panel.dataset.imageSource === selected;
      panel.hidden = !active;
      panel.querySelectorAll('input').forEach((input) => { input.disabled = !active; });
    });
  }
  imageOptions.forEach((option) => option.addEventListener('change', updateImageOptions));
  updateImageOptions();
});

document.querySelectorAll('[data-share-path]').forEach((button) => {
  button.addEventListener('click', async () => {
    const url = new URL(button.dataset.sharePath, document.querySelector('meta[name="share-base"]')?.content || window.location.origin).href;
    const status = button.parentElement.querySelector('.share-status');
    try {
      if (!button.dataset.copyOnly && navigator.share) {
        await navigator.share({ title: button.dataset.shareTitle, text: button.dataset.shareAffiliate === 'true' ? '#ad' : '', url });
        if (status) status.textContent = '';
      } else if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
        if (status) status.textContent = 'Link copied';
      } else {
        const input = document.createElement('textarea');
        input.value = url;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        const copied = document.execCommand('copy');
        input.remove();
        if (!copied) throw new Error('Copy failed');
        if (status) status.textContent = 'Link copied';
      }
    } catch (error) {
      if (status) status.textContent = error.name === 'AbortError' ? '' : 'Unable to copy link';
    }
  });
});