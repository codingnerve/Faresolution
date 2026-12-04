import { Ban, Cookie, HardDrive, Mail, Scale, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LegalDraftNotice, Placeholder } from "@/components/company/CompanyHeader";
import {
  LegalCallout,
  LegalDocument,
  LegalList,
  LegalP,
  LegalSubhead,
  LegalTable,
  type LegalGlanceItem,
  type LegalSection,
} from "@/components/company/LegalDocument";
import type { FaqItem } from "@/lib/data/types";
import { MAX_STORED_ORDERS } from "@/lib/orders/limits";
import { buildMetadata } from "@/lib/seo";
import { OWNER_CONTACT } from "@/lib/site";

const title = "Privacy Policy";
const description =
  "How Faresolution handles information: what your browser stores, what reaches our server, your rights under India's DPDP Act, cookies, retention and how to contact us.";

export const metadata: Metadata = buildMetadata({ title, description, path: "/privacy" });

const EFFECTIVE = "26 November 2026";
const UPDATED = "4 December 2026";

const link = "font-medium text-blue-ink underline decoration-blue/30 underline-offset-2 hover:decoration-blue";
const email = (
  <a href={OWNER_CONTACT.emailHref} className={link}>
    {OWNER_CONTACT.email}
  </a>
);

const GLANCE: LegalGlanceItem[] = [
  {
    icon: Ban,
    title: "We don't sell personal information",
    body: "Not to vendors, advertisers or anyone else. Paying vendors never get visitor data.",
  },
  {
    icon: HardDrive,
    title: "Only the demo checkout sends your details",
    body: "Saved products, your compare list, cart and form entries stay on your device. Contact and billing details typed into the demo checkout are saved on our server. What you type into its test card form is not sent or saved.",
  },
  {
    icon: ShieldCheck,
    title: "No tracking scripts",
    body: "No analytics, advertising pixels or social media trackers. No third-party scripts are loaded.",
  },
  {
    icon: Cookie,
    title: "No cookies for visitors",
    body: "Browsing, shortlisting and the demo checkout work without cookies. The one cookie our code sets keeps the site's admin signed in.",
  },
  {
    icon: Scale,
    title: "Rights under the DPDP Act",
    body: "Access, correction, erasure, withdrawing consent, nominating someone and raising a grievance.",
  },
  {
    icon: Mail,
    title: "One address for requests",
    body: `Write to ${OWNER_CONTACT.email} about anything in this policy.`,
  },
];

const SECTIONS: LegalSection[] = [
  {
    id: "overview",
    heading: "Overview",
    body: (
      <>
        <LegalP>
          This policy explains how Faresolution handles information when you use faresolution.com, a directory that
          helps people find, compare and shortlist business software. It covers visitors to the site, people who use
          its forms or its demo checkout, and software vendors whose products are listed.
        </LegalP>
        <LegalP>
          The site is currently a preview before launch. Visitor and vendor accounts, the newsletter, review
          collection, listing claims and buyer requests are not live yet. There is a demo cart and checkout: nothing is
          really bought, paid for or delivered, but the details entered at checkout are saved on our server. This
          policy describes how the site works today, and says what will change before any of those features open.
        </LegalP>
        <LegalP>
          The organisation responsible for the site is <Placeholder>operator legal name and address</Placeholder>.
        </LegalP>
        <LegalCallout>
          <strong className="font-semibold text-navy">Effective date</strong> &mdash; {EFFECTIVE}
          <br />
          <strong className="font-semibold text-navy">Last updated</strong> &mdash; {UPDATED}
        </LegalCallout>
      </>
    ),
  },
  {
    id: "collection",
    heading: "Information we collect",
    body: (
      <>
        <LegalSubhead>Information you provide</LegalSubhead>
        <LegalP>
          The newsletter, contact, review, listing claim and vendor interest forms ask for the following. Today, what
          you enter in them is stored only in your own browser and is not sent to us or to any vendor. The demo checkout
          is different and is described next.
        </LegalP>
        <LegalList
          items={[
            { title: "Newsletter", body: "your email address." },
            { title: "Contact form", body: "your name, email address, company, topic and message." },
            { title: "Review drafts", body: "the product, your ratings and review text, your name, job title, industry, company size and how long you have used the product." },
            { title: "Listing claims and vendor interest", body: "your name, work email, company, company website, role and the product concerned." },
          ]}
        />
        <LegalSubhead>Demo checkout: saved on our server</LegalSubhead>
        <LegalP>
          The demo checkout is a test of ordering. No real purchase or payment takes place, nothing is delivered, and it
          never asks for real card, bank or password details. If you choose to pay by card, the payment page has a card
          form that accepts only the test card numbers listed on it. What you type in that form stays in your browser
          and is never sent to us or stored; only the matched test card&rsquo;s result (succeeded, declined or pending)
          is sent.
        </LegalP>
        <LegalP>
          From the moment you press &ldquo;Continue to test payment&rdquo;, the following is saved in a file on our
          server:
        </LegalP>
        <LegalList
          items={[
            { title: "What you type", body: "your full name, email address, phone number and billing address (street address, city, state or region, postal code and country)." },
            { title: "Your order", body: "the products and quantities, any demo coupon applied, the simulated prices and totals, the payment method you chose to simulate (test card, PayPal or Razorpay; no payment provider is contacted), an order reference and when the order was created and last changed." },
            { title: "Simulated results", body: "the outcome (successful, failed or pending), made-up transaction reference and time of each simulated payment, and the order's demo delivery status." },
          ]}
        />
        <LegalP>
          The site&rsquo;s admin can see all of this after signing in. Once a payment has been simulated, the
          order&rsquo;s confirmation page shows your name, email address and billing address to anyone who has the web
          address of that page or of the order&rsquo;s payment page, so share neither with people you would not give
          those details to. Made-up details are fine, and please don&rsquo;t enter anyone else&rsquo;s.
        </LegalP>
        <LegalSubhead>Stored automatically in your browser</LegalSubhead>
        <LegalList
          items={[
            { title: "Saved products", body: "the shortlist you build with the Save button." },
            { title: "Compare list", body: "the products you add to a comparison." },
            { title: "Demo cart", body: "the products and quantities you add to the cart." },
            { title: "Demo coupon", body: "the coupon code you apply, if any." },
            { title: "Form entries", body: "the form entries above, up to the latest 100." },
          ]}
        />
        <LegalSubhead>Collected automatically by our server</LegalSubhead>
        <LegalP>
          Like any website, the server that delivers these pages receives the technical details your browser sends with
          each request: your IP address, browser and device type, the page requested, the referring page and the time.
          We add nothing to these and run no analytics on them.
        </LegalP>
      </>
    ),
  },
  {
    id: "use",
    heading: "How we use information",
    body: (
      <>
        <LegalP>We use information to:</LegalP>
        <LegalList
          items={[
            { body: "Show your saved products, compare list, cart and draft entries when you come back (in your browser only)." },
            { body: "Run the demo checkout: create your test order, show its record, and let the site's admin look up orders, confirm or fail pending test payments and mark paid ones as processing or delivered." },
            { body: "Deliver pages, keep the site secure and diagnose faults, using the server request details." },
            { body: "After launch: respond to enquiries, publish verified reviews, pass buyer requests to the vendor you choose and send newsletters you sign up for." },
            { body: "Comply with legal obligations and protect our rights and the rights of others." },
          ]}
        />
        <LegalP>
          <strong className="font-semibold text-navy">We do not sell personal information</strong>, and we never use it
          to decide how products are ranked or which products our editors recommend.
        </LegalP>
        <LegalP>
          Legal basis for handling demo checkout details:{" "}
          <Placeholder>legal basis for processing demo checkout details</Placeholder>
        </LegalP>
      </>
    ),
  },
  {
    id: "reviews-vendors",
    heading: "Reviews, vendors and buyer requests",
    body: (
      <>
        <LegalP>
          These features open at launch. Before they do, this section will be expanded. These rules will apply:
        </LegalP>
        <LegalList
          items={[
            { title: "Reviewer verification", body: "details used to check that a reviewer is a real user (such as a work email) are used only for verification and are never published or given to vendors." },
            { title: "Published reviews", body: "show the review, the ratings and how it was verified. Your name and company are shown only if you choose; your email address never is." },
            { title: "Buyer requests", body: "a demo or contact request goes only to the vendor you choose, with only the details you choose to share." },
            { title: "Vendors", body: "see aggregate counts of profile views and website clicks, never tied to an individual visitor. Paying for a vendor plan never changes how reviews are treated or how products are ordered." },
          ]}
        />
      </>
    ),
  },
  {
    id: "sharing",
    heading: "How we share information",
    body: (
      <>
        <LegalP>
          Today, nothing you enter in the newsletter, contact, review, listing claim or vendor interest forms reaches
          us. Demo checkout details are saved on our server, and the site sends them to no vendor, advertiser or payment
          provider. Anyone you give your order&rsquo;s web address to can see what its confirmation page shows.
          Personal information held on our systems may be shared only with:
        </LegalP>
        <LegalList
          items={[
            { title: "Service providers", body: "for hosting, email and communications, bound by confidentiality and security obligations and allowed to use it only to provide their service to us." },
            { title: "Vendors you choose", body: "when you send a buyer request to them." },
            { title: "Professional advisers", body: "such as lawyers, auditors and insurers." },
            { title: "Authorities", body: "where the law requires it, or to protect rights and safety." },
            { title: "A successor business", body: "in a merger, acquisition or restructuring, with notice where required." },
          ]}
        />
        <LegalP>
          Product profiles link to vendors&rsquo; own websites. When you follow one you leave Faresolution, and the
          vendor&rsquo;s privacy policy applies.
        </LegalP>
      </>
    ),
  },
  {
    id: "security",
    heading: "Data security",
    body: (
      <>
        <LegalP>
          The site is served only over HTTPS, loads no third-party scripts, and serves its own fonts and images, so
          viewing a page does not contact other companies. Demo checkout details are saved in a file on our server: the
          admin pages that list them need the admin&rsquo;s sign-in, while a single order&rsquo;s confirmation page needs
          only its web address. At launch, personal information we hold will be protected with reasonable technical and
          organisational measures, including access controls and least-privilege access.
        </LegalP>
        <LegalP>
          Information in your browser&rsquo;s storage is available to anyone who uses your browser profile, and your
          browser history can hold the web address of a demo order, so clear both on a shared device. No system is
          completely secure; if a breach affects your personal information we will notify you and the authorities as the
          law requires.
        </LegalP>
      </>
    ),
  },
  {
    id: "retention",
    heading: "Retention",
    body: (
      <>
        <LegalList
          items={[
            { title: "Browser storage", body: "kept until you clear it or remove items yourself. Form entries are capped at the latest 100; older ones are removed automatically." },
            {
              title: "Demo orders",
              body: `saved on our server. The demo store keeps at most ${MAX_STORED_ORDERS} orders and removes the oldest unpaid ones first, then the oldest others, as new ones arrive. There is no time-based deletion, and the site has no button for deleting one.`,
            },
            { title: "Server request details", body: <Placeholder>log contents and retention period</Placeholder> },
            { title: "After launch", body: "enquiries are kept while a conversation is active and for a reasonable period after; newsletter details until you unsubscribe; longer only where the law requires." },
          ]}
        />
      </>
    ),
  },
  {
    id: "rights",
    heading: "Your rights and choices",
    body: (
      <>
        <LegalP>
          Under India&rsquo;s Digital Personal Data Protection Act, 2023, and other laws such as the GDPR where they
          apply, you have the right to:
        </LegalP>
        <LegalList
          items={[
            { body: "Access the personal information we hold about you, and ask for it to be corrected or erased." },
            { body: "Withdraw consent for any processing that relies on it, as easily as you gave it." },
            { body: "Nominate another person to exercise your rights if you die or become unable to." },
            { body: "Have a grievance addressed, and complain to the Data Protection Board of India if you are not satisfied." },
          ]}
        />
        <LegalP>
          Because the site&rsquo;s forms, saved lists and cart are stored in your browser, you can see and erase that
          information yourself: clear this site&rsquo;s data in your browser settings, use a review draft&rsquo;s Clear
          draft button, unsave products or remove items from your cart. For anything else, write to {email}. We respond
          within the time the law requires.
        </LegalP>
        <LegalP>
          Clearing your browser&rsquo;s data does not remove a demo order saved on our server. You can email {email} to
          ask for your demo order details to be removed; please include the order reference shown on the order&rsquo;s
          record.
        </LegalP>
      </>
    ),
  },
  {
    id: "cookies",
    heading: "Cookies",
    body: (
      <>
        <LegalP>
          The site&rsquo;s own code sets <strong className="font-semibold text-navy">no cookies for visitors</strong>{" "}
          and runs no analytics or advertising, so there is no cookie banner to accept. The one cookie it sets is for the
          site&rsquo;s admin, on signing in to the password-protected admin area. The other entries below are in your
          browser&rsquo;s local storage. What is kept there stays on your device, except that placing a demo order sends
          your cart and any applied coupon code to our server.
        </LegalP>
        <LegalTable
          caption="Browser storage and cookies used by Faresolution"
          columns={["Name", "Type", "Purpose", "When it is set"]}
          rows={[
            ["faresolution:saved-products", "Local storage, necessary", "Remembers the products you saved.", "When you press Save on a product."],
            ["faresolution:compare", "Local storage, necessary", "Remembers the products in your comparison.", "When you add a product to compare."],
            ["faresolution:submissions", "Local storage, necessary", "Keeps what you entered in the newsletter, contact, review and vendor forms.", "When you submit one of those forms or save a review draft."],
            ["faresolution:cart", "Local storage, necessary", "Remembers the products and quantities in your demo cart.", "When you add a product to the cart."],
            ["faresolution:coupon", "Local storage, necessary", "Remembers the demo coupon code you applied, so the checkout shows the same total.", "When you apply a coupon code."],
            ["fr_admin_session", "Cookie, necessary", "Keeps the site's admin signed in. It is sent only to the admin pages and expires after 8 hours.", "Only when the admin signs in."],
          ]}
        />
        <LegalP>
          If other cookies or analytics are ever introduced, this table will be updated first, and any that are not
          strictly necessary will be set only after you agree.
        </LegalP>
      </>
    ),
  },
  {
    id: "international",
    heading: "International transfers",
    body: (
      <LegalP>
        Information kept only in your browser stays on your device. Server request details and demo order details are
        processed where the site is hosted: <Placeholder>hosting provider and country</Placeholder>. If we later use
        service providers in other countries, we will do so only as Indian law permits and with appropriate safeguards.
      </LegalP>
    ),
  },
  {
    id: "children",
    heading: "Children’s privacy",
    body: (
      <LegalP>
        Faresolution is meant for people choosing software for work and is not directed at children. We do not knowingly
        collect personal information from anyone under 18. If you believe a child has given us personal information,
        contact us and we will delete it.
      </LegalP>
    ),
  },
  {
    id: "changes",
    heading: "Changes to this policy",
    body: (
      <LegalP>
        We will update this policy before any feature that collects personal information opens, and whenever our
        practices change. The &ldquo;Last updated&rdquo; date at the top will change with it, and material changes will
        be announced on the site.
      </LegalP>
    ),
  },
  {
    id: "contact",
    heading: "Contact us and grievances",
    body: (
      <>
        <LegalP>
          For questions about this policy, a request about your information or a grievance, contact us at {email}, call{" "}
          <a href={OWNER_CONTACT.phoneHref} className={link}>
            {OWNER_CONTACT.phone}
          </a>
          . The{" "}
          <Link href="/contact" className={link}>
            contact form
          </Link>{" "}
          is not connected to email yet (entries stay in your browser), so please write or call directly for now.
        </LegalP>
        <LegalP>
          Grievance officer: <Placeholder>name and designation</Placeholder>.
        </LegalP>
      </>
    ),
  },
];

const FAQ: FaqItem[] = [
  {
    q: "Does Faresolution sell my data?",
    a: "No. We do not sell personal information to vendors, advertisers or anyone else, and paying vendors never receive visitor data.",
  },
  {
    q: "What information does Faresolution collect?",
    a: "Today, the newsletter, contact, review and vendor forms, your saved and compare lists and your cart are stored in your own browser. If you place a demo order, the name, email address, phone number and billing address you enter are saved on our server with the order, where the site's admin can see them. The payment page's card form accepts only listed test cards, and what you type there is never sent to us or stored. Our server also receives the standard request details every website receives, such as your IP address and browser type.",
  },
  {
    q: "Does the site use cookies or analytics?",
    a: "There are no cookies for visitors and no analytics, advertising or social media tracking. The one cookie the site's own code sets keeps the site's admin signed in. Your browser's local storage holds saved products, your compare list, your cart, any applied coupon code and form entries.",
  },
  {
    q: "What are my rights under the DPDP Act?",
    a: "You can access your personal information, ask for it to be corrected or erased, withdraw consent, nominate someone to act for you and have a grievance addressed.",
  },
  {
    q: "How do I make a request or complaint?",
    a: `Email ${OWNER_CONTACT.email}. Data stored in your browser can be removed at any time by clearing this site's data in your browser settings. That does not remove a demo order saved on our server; email us to ask for its details to be removed, quoting the order reference.`,
  },
  {
    q: "Will vendors see who viewed their product?",
    a: "No. Vendors will only see aggregate counts of views and clicks, never tied to an individual. A buyer request reaches a vendor only when you choose to send it.",
  },
  {
    q: "How long is information kept?",
    a: `Browser storage stays until you clear it, with form entries capped at the latest 100. Demo orders saved on our server: at most ${MAX_STORED_ORDERS} are kept, and as new ones arrive the oldest unpaid ones are removed first, then the oldest others. There is no time-based deletion; you can email us to ask for yours to be removed. After launch, enquiries are kept for as long as needed to handle them and newsletter details until you unsubscribe.`,
  },
];

export default function PrivacyPage() {
  return (
    <LegalDocument
      title={title}
      intro={
        <p>
          How Faresolution handles information across the site: what your browser stores, what reaches our server, your
          rights, and what will change at launch.
        </p>
      }
      startId="collection"
      chips={["DPDP Act", "No tracking", "Your rights", "Security"]}
      effectiveDate={EFFECTIVE}
      updatedDate={UPDATED}
      notice={<LegalDraftNotice />}
      glance={GLANCE}
      sections={SECTIONS}
      faq={FAQ}
      related={[
        { title: "Terms of use", body: "What the directory is and how its information may be used.", href: "/terms" },
        { title: "Review guidelines", body: "How reviews are collected, checked and published.", href: "/review-guidelines" },
        { title: "Questions?", body: "Contact us about privacy, your data or anything else.", href: "/contact" },
      ]}
      contactEmail={{ label: OWNER_CONTACT.email, href: OWNER_CONTACT.emailHref }}
    />
  );
}
