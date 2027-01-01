import { Disclosure, DisclosureButton, DisclosurePanel } from "@headlessui/react";
import { faFacebook, faInstagram } from "@fortawesome/free-brands-svg-icons";
import { faBars, faXmark } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import clsx from "clsx";
import { useEffect } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { fetchSite, getSubscribeUrl } from "../lib/api";
import { useLoad } from "../hooks/useLoad";
import { safeUrl } from "../lib/format";
import { Button } from "./catalyst/button";
import { Container } from "./Container";
import { Logo } from "./Logo";
import { SubscribeBand } from "./SubscribeBand";

const social = [
  { name: "Facebook", href: "https://www.facebook.com/pknavl", icon: faFacebook },
  { name: "Instagram", href: "https://www.instagram.com/pechakuchaavl", icon: faInstagram }
];

/** Tailwind UI navbar, "dark with quick action". */
export function Layout() {
  const { data: site, failed } = useLoad(fetchSite, "site");
  const { pathname } = useLocation();

  // A new page starts at its top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const navigation = [
    { name: "Events", href: "/events" },
    { name: "What is PechaKucha?", href: "/about" },
    { name: "Present", href: "/be-a-presenter" },
    { name: "Sponsors", href: "/sponsors" },
    ...(site?.organizers.length ? [{ name: "Organizers", href: "/organizers" }] : [])
  ];
  const tickets = safeUrl(site?.upcomingEvents.find((event) => event.ticketUrl)?.ticketUrl);

  const link = ({ isActive }: { isActive: boolean }) =>
    clsx(
      "rounded-md px-3 py-2 text-sm font-medium",
      isActive ? "bg-white/10 text-white" : "text-zinc-300 hover:bg-white/5 hover:text-white"
    );

  return (
    <div className="flex min-h-dvh flex-col">
      <Disclosure as="header" key={pathname} className="bg-zinc-950 text-white">
        <Container className="flex h-16 items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 font-black tracking-tight">
            <Logo />
            <span>
              PechaKucha Night <span className="font-medium text-zinc-400">Asheville</span>
            </span>
          </Link>
          <nav aria-label="Main" className="hidden gap-1 lg:flex">
            {navigation.map((item) => (
              <NavLink key={item.href} to={item.href} className={link}>
                {item.name}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Button
              color="yellow"
              className="max-sm:hidden"
              href={tickets ?? getSubscribeUrl()}
              target="_blank"
              rel="noreferrer"
            >
              {tickets ? "Get tickets" : "Subscribe"}
            </Button>
            <DisclosureButton className="group rounded-md p-2 text-zinc-400 hover:bg-white/5 hover:text-white lg:hidden">
              <span className="sr-only">Menu</span>
              <FontAwesomeIcon icon={faBars} className="size-5 group-data-open:hidden!" />
              <FontAwesomeIcon icon={faXmark} className="hidden! size-5 group-data-open:inline!" />
            </DisclosureButton>
          </div>
        </Container>
        <DisclosurePanel as="nav" aria-label="Main" className="space-y-1 px-4 pb-4 lg:hidden">
          {navigation.map((item) => (
            <NavLink
              key={item.href}
              to={item.href}
              className={(state) => clsx(link(state), "block")}
            >
              {item.name}
            </NavLink>
          ))}
          <a
            href={tickets ?? getSubscribeUrl()}
            target="_blank"
            rel="noreferrer"
            className="block rounded-md px-3 py-2 text-sm font-semibold text-yellow-400 sm:hidden"
          >
            {tickets ? "Get tickets" : "Subscribe"}
          </a>
        </DisclosurePanel>
      </Disclosure>

      <main className="flex-1">
        {site ? (
          <Outlet context={site} />
        ) : (
          <Container className="py-24 text-center text-zinc-500">
            {failed ? "The site is temporarily unavailable. Please try again soon." : "Loading…"}
          </Container>
        )}
      </main>

      <SubscribeBand />
      <footer className="bg-zinc-950 text-sm text-zinc-400">
        <Container className="flex flex-col gap-4 py-10 md:flex-row md:justify-between">
          <p>
            PechaKucha Night Asheville is{" "}
            {site?.organizers.length ? (
              <Link to="/organizers" className="underline hover:text-white">
                organized by local volunteers
              </Link>
            ) : (
              "organized by local volunteers"
            )}
            .
          </p>
          <p className="flex flex-wrap gap-x-6 gap-y-2">
            {social.map(({ name, href, icon }) => (
              <a
                key={name}
                href={href}
                target="_blank"
                rel="noreferrer"
                className="hover:text-white"
              >
                <FontAwesomeIcon icon={icon} className="mr-1.5" />
                {name}
              </a>
            ))}
            <a href="mailto:talk@pechakuchaavl.org" className="hover:text-white">
              talk@pechakuchaavl.org
            </a>
            <a
              href="https://www.pechakucha.com"
              target="_blank"
              rel="noreferrer"
              className="hover:text-white"
            >
              PechaKucha worldwide
            </a>
          </p>
        </Container>
      </footer>
    </div>
  );
}
