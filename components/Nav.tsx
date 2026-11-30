
'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Menu, X, ArrowUpRight } from 'lucide-react';
import { useState } from 'react';

const links = [
  ['/publish', 'Publish'],
  ['/services', 'Services'],
  ['/programs', 'Growth programs'],
  ['/portfolio', 'Our work'],
  ['/books', 'Books'],
  ['/about', 'About'],
  ['/insights', 'Insights'],
];

export default function Nav() {
  const [open, setOpen] = useState(false);

  return (
    <header className="site-header">
      <div className="announcement">
        PUBLISHING WITHOUT COMPROMISE
        <span> · </span>
        GLOBAL SERVICES FOR INDEPENDENT AUTHORS
      </div>

      <nav
        className="nav-inner"
        aria-label="Main navigation"
      >
        <Link
          href="/"
          aria-label="Legavora homepage"
          onClick={() => setOpen(false)}
          style={{
            display: 'flex',
            alignItems: 'center',
            flexShrink: 0,
            textDecoration: 'none',
          }}
        >
          <Image
            src="/legavora-logo.png"
            alt="Legavora Global Services Ltd"
            width={180}
            height={120}
            priority
            style={{
              width: 'clamp(110px, 12vw, 155px)',
              height: 'auto',
              maxHeight: '88px',
              objectFit: 'contain',
              display: 'block',
            }}
          />
        </Link>

        <div className="desktop-links">
          {links.map(([href, title]) => (
            <Link key={href} href={href}>
              {title}
            </Link>
          ))}
        </div>

        <div className="nav-actions">
          <Link
            className="login-link"
            href="/login"
          >
            Author portal
          </Link>

          <Link
            className="nav-cta"
            href="/contact"
          >
            Start a project
            <ArrowUpRight size={15} />
          </Link>
        </div>

        <button
          type="button"
          aria-label={
            open
              ? 'Close navigation'
              : 'Open navigation'
          }
          aria-expanded={open}
          aria-controls="mobile-navigation"
          className="menu-toggle"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </nav>

      {open && (
        <div
          className="mobile-menu"
          id="mobile-navigation"
        >
          {links.map(([href, title]) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
            >
              {title}
            </Link>
          ))}

          <Link
            href="/login"
            onClick={() => setOpen(false)}
          >
            Author portal
          </Link>

          <Link
            href="/contact"
            onClick={() => setOpen(false)}
          >
            Start a project
          </Link>
        </div>
      )}
    </header>
  );
}
