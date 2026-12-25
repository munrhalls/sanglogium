// If Anna presses the button of a form before the page's code has loaded, does
// what she typed, her password too, end up in the web address?
//
// Cannot lie: The forms are taken from the pages as the server first sends them,
// and the same reading finds the password in the address of a plain form.

import { prove, customer, openPage, SHOP } from './shop.test.ts'
import { setPage } from './stand-ins/navigation.mjs'

prove('If Anna presses the button of a form before the page\'s code has loaded, does what she typed, her password too, end up in the web address?', 'no', async () => {
  const { createElement } = await import('react')
  const { renderToString } = await import('react-dom/server')
  const { JSDOM } = await import('jsdom')
  // The names of the fields a browser itself would put into the address, form by form.
  const intoAddress = (html) => [...new JSDOM(html, { url: `${SHOP}/page` }).window.document.forms]
    .filter((form) => form.method === 'get' && /^https?:/.test(form.action))
    .flatMap((form) => [...form.elements].map((field) => field.name).filter(Boolean))
  if (intoAddress('<form><input name="password"></form>').join() !== 'password') throw new Error('control: a plain form was found safe')

  const anna = await customer('anna')
  const screens = { 'account page': (await openPage(anna, '.')).element }
  for (const name of ['SignInForm', 'SignUpForm', 'ForgotPasswordForm', 'ResetPasswordForm']) {
    screens[name] = createElement((await import(`@/features/auth/ui/${name}`)).default)
  }
  setPage({ router: {}, searchParams: new URLSearchParams({ token: 'reset-token' }), pathname: '/page' })
  for (const [name, element] of Object.entries(screens)) {
    const html = renderToString(element)
    if (!html.includes('<form')) throw new Error(`control: ${name} shows no form`)
    const leaked = intoAddress(html)
    if (leaked.length) return `on the ${name}: ${leaked.join(', ')}`
  }
  return null
})
