import { Nav } from "./components/Nav";
import { Hero } from "./components/Hero";
import { AttackLab, FinalCta, Footer, How, Problem, Proof, Solution } from "./components/Sections";

export default function App() {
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
