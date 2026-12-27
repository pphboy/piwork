import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Alert, MantineProvider } from '@mantine/core';

// Both desktop renderers reconcile HTML strings. Render the real library shell once
// at build time rather than mounting and destroying a React root for every status.
// Keep the existing CSP and theme. No runtime style, generated ID or embedded JS.
export function alertTemplate() {
  const markup = renderToStaticMarkup(createElement(MantineProvider, {
    withCssVariables: false, withStaticClasses: false, withGlobalClasses: false,
  }, createElement(Alert, {
    id: 'pw-alert', unstyled: true, icon: 'PW_ICON', className: 'pw-alert PW_CLASSES',
    classNames: { wrapper: 'pw-alert-inner', icon: 'pw-alert-icon', body: 'pw-alert-body', message: 'pw-alert-message' },
  }, 'PW_MESSAGE')));
  const template = markup.replace(/ (?:style|aria-describedby|id)="[^"]*"/g, '')
    .replace('role="alert"', 'role="PW_ROLE" PW_ID');
  for (const slot of ['PW_CLASSES', 'PW_ROLE', 'PW_ID', 'PW_MESSAGE', 'PW_ICON']) {
    if (template.split(slot).length !== 2) throw new Error('Invalid Mantine Alert slot ' + slot);
  }
  return template;
}
