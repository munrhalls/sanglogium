import type { Metadata } from "next";
import { ContentLayout } from "@/features/shell";

const title = "FAQ — Sang Logium";
const description =
  "Answers to frequently asked questions about ordering, shipping, returns, warranties, and product authenticity at Sang Logium.";
const url = "https://sanglogium.com/faq";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: { title, description, url, type: "website", images: ["/images/share.jpg"] },
};

const faqs: { question: string; answer: string }[] = [
  {
    question: "Is this a real shop?",
    answer:
      "No. Sang Logium is a portfolio project. Everything works, but payments run in Stripe's test mode and no parcel is sent. The other answers describe how the shop would run.",
  },
  {
    question: "How long will my order take to arrive?",
    answer:
      "Orders are processed within 1–2 business days. Delivery then takes 1–3 business days within Poland. See our Shipping Policy for full details.",
  },
  {
    question: "Can I track my order?",
    answer:
      "Yes. As soon as your order ships you will receive an email with a tracking number, and you can also follow it from the Order Status section of your account.",
  },
  {
    question: "What is your returns policy?",
    answer:
      "Most items can be returned within 30 days of delivery in their original condition and packaging. Refunds are issued to your original payment method within 5–10 business days of inspection.",
  },
  {
    question: "Are your products genuine and warranty-backed?",
    answer:
      "The catalogue describes real products, but none are sold here, and Sang Logium has no connection with their makers.",
  },
  {
    question: "Which payment methods do you accept?",
    answer:
      "Visa and Mastercard. Stripe handles the card details; they never reach this shop. To try it, use the test card shown at checkout.",
  },
  {
    question: "Do you ship internationally?",
    answer:
      "Not yet. We deliver to addresses in Poland.",
  },
  {
    question: "How do I get product advice before buying?",
    answer:
      "Our audio specialists are happy to help you choose. Reach out through our Contact page and we'll recommend the right gear for your needs.",
  },
];

export default function FaqPage() {
  return (
    <ContentLayout
      title="Frequently Asked Questions"
      intro="Quick answers to the questions we hear most. Can't find what you need? Our team is one message away."
    >
      <div className="flex flex-col divide-y divide-border-secondary">
        {faqs.map((faq) => (
          <details key={faq.question} className="group py-4">
            <summary className="type-card-title flex cursor-pointer items-center justify-between gap-4 list-none">
              <span>{faq.question}</span>
              <span
                aria-hidden="true"
                className="text-text-caption transition-transform duration-200 group-open:rotate-45"
              >
                +
              </span>
            </summary>
            <p className="type-body text-text-secondary mt-3 text-pretty">
              {faq.answer}
            </p>
          </details>
        ))}
      </div>
    </ContentLayout>
  );
}
