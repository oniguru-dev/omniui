/**
 * omniui — Lightweight UI Framework
 * Built with Preact & UnoCSS | @omnidev
 */

import 'virtual:uno.css';
import './theme.css';
import { pages, layouts, route } from 'virtual:routes';

import { render, hydrate } from "preact";
import { Suspense, lazy, useLayoutEffect } from "preact/compat";
import { Router, Route, Switch, useLocation as useWouterLocation } from 'wouter-preact';

function useLocation() {
  const [location, setLocation] = useWouterLocation();
  return [route ? route(location) : location, setLocation] as const;
}

import FallbackPage from "./_static/Fallback";
import Fault from './_static/Fault';

import { ErrorBoundary, PageLoader, PageLoaderSignal } from "@omnixui/omniui";
import { AlertProvider } from "@/components/AlertContext";

function AlwaysOnTop() {
  const [location] = useLocation();

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [location]);

  return null;
}

// Layouts

function getLayoutChain(path: string): string[] {
  const chains: string[] = []; // chains of layouts
  const parts = path.split('/').filter(Boolean);

  let current = '';

  for (const part of parts) {
    current += '/' + part;
    if (layouts[current])
      chains.push(current);
  }

  if (layouts['/'] && !chains.includes('/'))
    chains.unshift('/'); // add root layout

  return chains;
}

const layoutCache = new Map<string, any>();

function getLayoutComponent(path: string) {
  if (!layoutCache.has(path)) // lazy load
    layoutCache.set(path, lazy(layouts[path]!));
  return layoutCache.get(path);
}

function LayoutRenderer({ children }: { children: any }) {
  const [location] = useLocation();
  const chain = route ? route(location) : location;
  const layoutChain = getLayoutChain(chain);

  // render layout chain

  let content = children;

  for (let i = layoutChain.length - 1; i >= 0; i--) {
    const LayoutComponent = getLayoutComponent(layoutChain[i]!);
    content = <LayoutComponent>{content}</LayoutComponent>;
  }

  return content;
}

// Router

const root = document.getElementById("root")!;

const tree = (
  <ErrorBoundary fallback={(error: Error, dismiss: () => void) =>
    <Fault error={error} dismiss={dismiss} />
  }><Router><AlwaysOnTop />
    <PageLoader fallback={<FallbackPage />}>
      <Suspense fallback={null}><PageLoaderSignal />
        <LayoutRenderer>
          <AlertProvider>
            <Switch>
              {Object.entries(pages).map(([path, loader]) => {
                return <Route key={path} path={path} component={
                  lazy(loader)
                } />;
              })}
              <Route component={lazy(
                () => import("./_static/404")
              )} />
            </Switch>
          </AlertProvider>
        </LayoutRenderer>
      </Suspense>
    </PageLoader>
  </Router></ErrorBoundary>
);

// hydration & render
if (root.hasChildNodes()) hydrate(tree, root);
else render(tree, root);

// hot-reload & service worker
if (import.meta.hot) import.meta.hot.accept();
else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
