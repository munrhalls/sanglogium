import type { Metadata } from "next";
import Link from "next/link";
import { ContentLayout, ContentSection } from "@/features/shell";

const title = "About Us — Sang Logium";
const description =
  "Sang Logium is a portfolio project: a complete audio shop with search, checkout, stock, orders and an owner's panel, built by one person.";
const url = "https://sanglogium.com/about-us";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: { title, description, url, type: "website", images: ["/images/share.jpg"] },
};

const linkClass = "underline underline-offset-4 transition-opacity hover:opacity-70";

export default function AboutUsPage() {
  return (
    <ContentLayout
      title="About Sang Logium"
      intro="Sang Logium is a portfolio project: a complete audio shop, designed, built and maintained by one person. Nothing here is sold or shipped."
    >
      <ContentSection heading="Try it">
        <ul className="list-disc pl-5 flex flex-col gap-2">
          <li>
            <strong>Buy something.</strong> Pick any{" "}
            <Link href="/products/headphones" className={linkClass}>
              pair of headphones
            </Link>{" "}
            and go through checkout. Payments run in Stripe&rsquo;s test mode: use card 4242 4242 4242 4242, any
            future date and any three digits. No money moves.
          </li>
          <li>
            <strong>Be the owner.</strong> The{" "}
            <Link href="/demo/manager" className={linkClass}>
              owner&rsquo;s panel demo
            </Link>{" "}
            shows orders, stock and sales on made-up data. Change anything.
          </li>
          <li>
            <strong>Read the code.</strong> All of it is{" "}
            <a
              href="https://github.com/munrhalls/sanglogium"
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              on GitHub
            </a>
            , with the design notes and the tests.
          </li>
        </ul>
      </ContentSection>

      <ContentSection heading="What happens when you pay">
        <p>
          Pay first reserves the stock, then asks Stripe for the payment. Stripe&rsquo;s signed message marks the order
          paid, writes the charge into a ledger, lowers the stock count in the shop and emails you a confirmation. If
          the browser closes or a message gets lost, a retry or the daily check finds the payment, and you are never
          charged twice.
        </p>
      </ContentSection>

      <ContentSection heading="Built with">
        <p>
          Next.js, React and TypeScript on Cloudflare Workers. Sanity holds the catalogue, Turso the orders, stock and
          accounts. Stripe takes payments, Resend sends email and AlleKurier quotes live courier prices.
        </p>
      </ContentSection>

      <ContentSection heading="Brands and products">
        <p>
          The products are real, so the catalogue behaves like a real one. Their names and pictures belong to their
          makers, and Sang Logium has no connection with them.
        </p>
      </ContentSection>
    </ContentLayout>
  );
}
