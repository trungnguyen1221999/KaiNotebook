import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpenText, LayoutTemplate, MessageSquareText, Share2, Sparkles } from "lucide-react";

import { Logo } from "@/components/auth/logo";
import { PricingFaq } from "@/components/billing/pricing-plans";
import { getCurrentUser } from "@/lib/auth/session";
import { describePlan } from "@/lib/billing/plans";
import { getPlans } from "@/lib/billing/service";
import { getPublicTemplates } from "@/lib/notebooks/queries";
import { FeatureGrid } from "@/components/landing/feature-grid";
import { HeroMockup } from "@/components/landing/hero-mockup";
import { LandingNav } from "@/components/landing/landing-nav";
import { LandingPricing } from "@/components/landing/landing-pricing";
import { TemplateShowcase } from "@/components/landing/template-showcase";
import { BrandIcon } from "@/components/ui/brand-icon";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Kai NoteBook · The notebook with a mind of its own",
  description:
    "Developer notes with an AI sidekick: sketch architecture diagrams, keep code and equations on the page, ramble out loud and get tidy notes, research the docs on the web, and keep pages fresh on a schedule.",
};

const accentText = "text-brand-accent";

function SectionHeading({ eyebrow, title, body }: { eyebrow: string; title: React.ReactNode; body: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-sm font-medium text-brand-accent">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
      <p className="mt-4 text-pretty text-muted-foreground sm:text-lg">{body}</p>
    </div>
  );
}

const STEPS = [
  {
    icon: LayoutTemplate,
    title: "Grab a page",
    body: "Pick from 15 templates — technical notes, project boards, mind maps, Cornell notes, planners — or a blank sheet if you're feeling brave.",
  },
  {
    icon: MessageSquareText,
    title: "Write, draw, or just ask",
    body: "Grab the pen, type, talk, or tell the agent what you need. It fills the page with real, editable notes and diagrams — not some flat picture you can't touch.",
  },
  {
    icon: Share2,
    title: "Share it, export it, automate it",
    body: "Send a link, download a PDF, or set the agent loose to add fresh pages every morning while you're still asleep.",
  },
];

export default async function Home() {
  const user = await getCurrentUser();
  const [plans, templates] = await Promise.all([getPlans(), getPublicTemplates()]);
  const signedIn = user !== null;
  // Signed-out visitors go through the sign-in page, which also offers "Continue as guest".
  const primary = signedIn ? { href: "/dashboard", label: "Open notebooks" } : { href: "/sign-in", label: "Start writing — it’s free" };

  return (
    <div className="relative overflow-x-clip">
      <LandingNav user={user} />

      <main>
        {/* Hero */}
        <section className="relative px-4 pt-16 pb-20 sm:px-6 sm:pt-24">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,rgb(0_0_0/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(0_0_0/0.04)_1px,transparent_1px)] bg-size-[44px_44px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,black_40%,transparent_100%)] dark:bg-[linear-gradient(to_right,rgb(255_255_255/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.05)_1px,transparent_1px)]"
          />
          <div className="mx-auto max-w-3xl text-center">
            <a
              href="#features"
              className="inline-flex items-center gap-2 rounded-full border bg-card/80 py-1 pr-3 pl-1 text-xs font-medium text-muted-foreground shadow-xs backdrop-blur transition-colors hover:text-foreground"
            >
              <span className="flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-brand-foreground">
                <Sparkles className="size-3" />
                New
              </span>
              Now with voice notes & AI on autopilot
              <ArrowRight className="size-3" />
            </a>

            <h1 className="mt-6 text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-6xl">
              The notebook that{" "}
              <span className="relative inline-block font-hand text-[1.25em] leading-none font-bold">
                <span className={accentText}>takes notes</span>
                <svg aria-hidden viewBox="0 0 200 12" className="absolute -bottom-1 left-0 h-3 w-full text-brand-accent/70" fill="none" preserveAspectRatio="none">
                  <path
                    d="M2 8 C 50 2, 100 11, 198 4"
                    stroke="currentColor"
                    strokeWidth={3}
                    strokeLinecap="round"
                    pathLength={1}
                    strokeDasharray={1}
                    className="motion-safe:animate-[ink-draw_1s_ease-out_0.4s_both]"
                  />
                </svg>
              </span>{" "}
              for you.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg text-pretty text-muted-foreground">
              Kai NoteBook is a cozy little notebook with an AI buddy living inside it. Ask it to sketch your architecture diagrams, go dig
              through the docs and the internet for you, or quietly keep your engineering notes updated while you ship.
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button
                nativeButton={false}
                render={<Link href={primary.href} />}
                className="h-11 w-full rounded-xl px-5 text-base shadow-lg shadow-brand/20 sm:w-auto"
              >
                {primary.label}
                <ArrowRight data-icon="inline-end" />
              </Button>
              <Button nativeButton={false} variant="outline" render={<Link href="/sample" />} className="h-11 w-full rounded-xl px-5 text-base sm:w-auto">
                <BookOpenText data-icon="inline-start" />
                View sample notebook
              </Button>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">Free forever. No credit card, no catch, no fine print.</p>
          </div>

          <div className="mt-16 sm:mt-20">
            <HeroMockup templates={templates} />
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 px-4 py-20 sm:px-6 sm:py-28">
          <SectionHeading
            eyebrow="Features"
            title={
              <>
                Pen & paper, with a very <span className={accentText}>enthusiastic assistant</span>
              </>
            }
            body="All the comfort of a real notebook, plus an agent that writes, draws, researches and plans right alongside you."
          />
          <div className="mx-auto mt-14 max-w-6xl">
            <FeatureGrid />
          </div>
        </section>

        {/* How it works */}
        <section className="px-4 py-20 sm:px-6 sm:py-24">
          <SectionHeading
            eyebrow="How it works"
            title="From blank page to “wait, that's already done?” in about a minute"
            body="No setup, no prompt-engineering degree required. Just open a notebook and go."
          />
          <ol className="mx-auto mt-14 grid max-w-5xl gap-6 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="relative rounded-3xl border bg-card p-6">
                <span className="absolute top-5 right-6 font-hand text-5xl leading-none font-bold text-muted-foreground/25">{i + 1}</span>
                <BrandIcon className="size-11 rounded-2xl shadow-lg shadow-brand/20">
                  <Icon className="size-5" />
                </BrandIcon>
                <h3 className="mt-5 text-lg font-semibold tracking-tight">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Templates */}
        <section id="templates" className="scroll-mt-20 py-20 sm:py-28">
          <div className="px-4 sm:px-6">
            <SectionHeading
              eyebrow="Templates"
              title={
                <>
                  A page for <span className="text-brand-accent underline decoration-2 underline-offset-4">every</span> kind of thinking
                </>
              }
              body="Technical notes, project boards, mind maps, planners and study layouts — basically everything except an app for your taxes. Every notebook remembers its favourite template for next time."
            />
          </div>
          <div className="mt-12">
            <TemplateShowcase templates={templates} />
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-20 px-4 py-20 sm:px-6 sm:py-28">
          <SectionHeading
            eyebrow="Pricing"
            title="Plans simple enough to explain in one breath"
            body={plans ? `Start free, forever. Go Pro for ${describePlan(plans.paid).replace(/^U/, "u")}` : "Start free, forever. Go Pro when you need more."}
          />
          {plans && (
            <>
              <div className="mt-14">
                <LandingPricing signedIn={signedIn} plans={plans} />
              </div>
              <div id="faq" className="scroll-mt-20">
                <PricingFaq plans={plans} />
              </div>
            </>
          )}
        </section>

        {/* Final CTA */}
        <section className="px-4 pb-20 sm:px-6 sm:pb-28">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] px-6 py-16 text-center sm:px-12 sm:py-20">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(0_0_0/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(0_0_0/0.04)_1px,transparent_1px)] bg-size-[44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)] dark:bg-[linear-gradient(to_right,rgb(255_255_255/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.05)_1px,transparent_1px)]"
            />
            <div className="relative">
              <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
                Your next notebook{" "}
                <span className="font-hand text-[1.2em] font-bold text-brand-accent">
                  draws itself.
                </span>
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-pretty text-muted-foreground sm:text-lg">
                {plans ? `${describePlan(plans.free).replace(/\.$/, "")} are on the house. No card, no catch.` : "Free to start. No card, no catch."}
              </p>
              <Button
                nativeButton={false}
                render={<Link href={primary.href} />}
                className="mt-8 h-11 rounded-xl px-6 text-base"
              >
                {primary.label}
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t px-4 py-10 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 sm:flex-row">
          <Link href="/" aria-label="Kai NoteBook home">
            <Logo />
          </Link>
          <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {[
              ["#features", "Features"],
              ["#templates", "Templates"],
              ["#pricing", "Pricing"],
              ["#faq", "FAQ"],
            ].map(([href, label]) => (
              <a key={href} href={href} className="transition-colors hover:text-foreground">
                {label}
              </a>
            ))}
          </nav>
          <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} Kai NoteBook</p>
        </div>
      </footer>
    </div>
  );
}
