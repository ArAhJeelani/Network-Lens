import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { App } from '../src/panel/App';
import { Details } from '../src/panel/Details';
import { dataset } from './fixtures';
it('opens idle without registering a listener', () => {
  const html = renderToStaticMarkup(
    <App
      listen={() => {
        throw Error();
      }}
    />,
  );
  expect(html).toContain('No requests recorded');
  expect(html).toContain('Start recording');
});
it('renders sanitized details', () => {
  const html = renderToStaticMarkup(<Details row={dataset(100)[0]!} close={() => {}} />);
  expect(html).toContain('Timings');
  expect(html).not.toContain('secret');
});
