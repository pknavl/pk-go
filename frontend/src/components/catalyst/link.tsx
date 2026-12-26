// Catalyst's Link, wired to React Router for in-app paths.
import * as Headless from '@headlessui/react'
import React, { forwardRef } from 'react'
import { Link as RouterLink } from 'react-router'

export const Link = forwardRef(function Link(
  { href, ...props }: { href: string } & React.ComponentPropsWithoutRef<'a'>,
  ref: React.ForwardedRef<HTMLAnchorElement>
) {
  return (
    <Headless.DataInteractive>
      {/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href) ? (
        <a {...props} href={href} ref={ref} />
      ) : (
        <RouterLink {...props} to={href} ref={ref} />
      )}
    </Headless.DataInteractive>
  )
})
