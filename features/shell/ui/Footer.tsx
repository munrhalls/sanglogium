import { cn } from "@/platform/utils/tailwind";
import { FaCcVisa, FaCcMastercard } from "react-icons/fa6";
import Link from "next/link";
import { NewsletterSignup } from "@/features/newsletter";

const SectionTitle = ({ title }: { title: string }) => (
  <div className={cn("type-overline", "text-brand-400")}>{title}</div>
);

const BrandLink = ({ brand }: { brand: string }) => (
  <Link
    href={`/products?brand=${encodeURIComponent(brand)}`}
    className={cn(
      "type-body",
      "transition-opacity duration-200 hover:opacity-70"
    )}
  >
    {brand}
  </Link>
);

const FooterLink = ({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) => (
  <Link
    href={href}
    className={cn(
      "type-body",
      "transition-opacity duration-200 hover:opacity-70"
    )}
  >
    {children}
  </Link>
);

export default function Footer() {
  const brands = [
    "Sennheiser",
    "HiFiMan",
    "Focal",
    "Audeze",
    "Meze Audio",
    "Dan Clark Audio",
    "Sony",
    "Audio-Technica",
    "Astell&Kern",
    "FiiO",
    "iFi Audio",
    "Topping",
    "Burson Audio",
    "Chord Electronics",
    "64 Audio",
    "Moondrop",
    "AudioQuest",
    "Dekoni Audio",
  ];

  return (
    <footer
      className={cn(
        "w-full bg-brand-800 text-brand-100",
        "border-t border-border-secondary"
      )}
    >
      <section
        className={cn(
          "mx-auto w-full max-w-content px-4 md:px-8",
          "pt-12 md:pt-16 lg:pt-20",
          "flex flex-col sm:flex-row items-center justify-between gap-8",
          "pb-10 mb-10",
          "border-b border-border-secondary"
        )}
      >
        <div>
          <p className="type-overline">New Arrivals. Exclusive Deals.</p>
          <p className="type-caption text-secondary-300 mt-1">
            Be the first to hear about new gear and offers.
          </p>
        </div>
        <div className="max-w-[480px]">
          <NewsletterSignup />
        </div>
      </section>
      <div
        className={cn(
          "mx-auto w-full max-w-content px-4 md:px-8",
          "py-12 md:py-16 lg:py-20",
          "grid grid-cols-1 gap-8 lg:gap-12",
          "md:grid-cols-4"
        )}
      >
        {/* PURCHASES */}
        <div
          className={cn("flex flex-col gap-4", "md:col-span-1 md:row-start-1")}
        >
          <SectionTitle title="PURCHASES" />
          <ul className={cn("flex flex-col gap-2")}>
            <li>
              <FooterLink href="/account/orders">Order Status</FooterLink>
            </li>
            <li>
              <FooterLink href="/shipping-policy">Shipping Policy</FooterLink>
            </li>
            <li>
              <FooterLink href="/returns-policy">Returns Policy</FooterLink>
            </li>
            <li>
              <FooterLink href="/account">My Account</FooterLink>
            </li>
          </ul>
        </div>

        {/* SUPPORT */}
        <div
          className={cn("flex flex-col gap-4", "md:col-span-1 md:row-start-1")}
        >
          <SectionTitle title="SUPPORT" />
          <ul className={cn("flex flex-col gap-2")}>
            <li>
              <FooterLink href="/contact">Contact Us</FooterLink>
            </li>
            <li>
              <FooterLink href="/faq">FAQ</FooterLink>
            </li>
          </ul>
        </div>

        {/* ABOUT US */}
        <div
          className={cn(
            "flex flex-col gap-4",
            "md:col-span-1 md:row-start-1"
          )}
        >
          <SectionTitle title="ABOUT US" />
          <ul className={cn("flex flex-col gap-2")}>
            <li>
              <FooterLink href="/about-us">About Us</FooterLink>
            </li>
            <li>
              <FooterLink href="/terms-of-service">Terms of Service</FooterLink>
            </li>
            <li>
              <FooterLink href="/privacy-policy">Privacy Policy</FooterLink>
            </li>
            <li>
              <FooterLink href="/demo/manager">Owner Panel (demo)</FooterLink>
            </li>
          </ul>
        </div>

        {/* BEST BRANDS */}
        <div
          className={cn(
            "flex flex-col gap-4",
            "md:col-span-1 md:col-start-4 md:row-start-1"
          )}
        >
          <SectionTitle title="BEST BRANDS" />
          <ul className={cn("columns-2 gap-x-6 gap-y-2")}>
            {brands.map((brand) => (
              <li key={brand} className="break-inside-avoid">
                <BrandLink brand={brand} />
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div
        className={cn(
          "mx-auto w-full max-w-content px-4 md:px-8",
          "flex flex-col sm:flex-row items-center justify-between gap-4",
          "border-t border-border-secondary",
          "py-6"
        )}
      >
        <p className={cn("type-caption", "text-secondary-300")}>
          &copy; {new Date().getFullYear()} Sang Logium. A portfolio project, not a real shop.{" "}
          <a
            href="https://github.com/munrhalls/sanglogium"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4 transition-opacity duration-200 hover:opacity-70"
          >
            Source code
          </a>
        </p>
        <div className={cn("flex items-center gap-3")}>
          <span className={cn("type-overline", "text-brand-400", "mr-1")}>
            We Accept
          </span>
          <FaCcVisa className="h-9 w-auto text-secondary-400" aria-label="Visa" />
          <FaCcMastercard className="h-9 w-auto text-secondary-400" aria-label="Mastercard" />
        </div>
      </div>
    </footer>
  );
}
