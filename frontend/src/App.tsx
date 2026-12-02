import { Nav } from "./components/Nav";
import { Hero } from "./components/Hero";
import { AttackLab, FinalCta, Footer, How, Problem, Proof, Solution } from "./components/Sections";
import { AppShell } from "./app/AppShell";
import { useRoute } from "./lib/route";

function Landing() {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="gridlines" aria-hidden="true" />
      <Nav />
      <main id="main">
        <Hero />
        <Problem />
        <Solution />
        <How />
        <Proof />
        <AttackLab />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}

export default function App() {
  const route = useRoute();
  return route.kind === "app" ? <AppShell page={route.page} view={route.view} item={route.item} /> : <Landing />;
}
