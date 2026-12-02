import type { Metadata } from "next";
import { Fragment } from "react";
import { OwnerForm } from "@/components/forms/OwnerForm";
import { RevealImage } from "@/components/motion/Reveal";
import { PageHero } from "@/components/shared/PageHero";
import { buttonClasses } from "@/components/ui/Button";
import { WhatsAppLink } from "@/components/layout/ContactLinks";
import { getContent, getPage } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const c = await getContent();
  return buildMetadata(c, getPage(c, "owners").seo, { path: "/owners", title: "List your villa or farmhouse near Indore" });
}

type Item = { title: string; body: string };

const FORM_DEFAULTS = {
  intro: "One form, about 10 minutes. No sign-in, no account. Tell us about your home and our partner team will WhatsApp you within 24 hours.",
  chips: ["Photography & listing handled", "Paid Meta, Google & WhatsApp ads", "You keep your calendar"],
};

/** "919926370448" → "+91 99263 70448" */
function formatWhatsApp(raw: string) {
  const d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  if (d.length === 10) return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
  return raw;
}

export default async function OwnersPage() {
  const c = await getContent();
  const page = getPage(c, "owners");

  return (
    <>
      {page.visible.map((s) => {
        const data = page.section(s.key)!;
        switch (s.key) {
          case "hero":
            return (
              <PageHero key={s.key} photo={data.photo("image")} title={data.text("title")} intro={data.text("intro")}>
                {data.text("buttonLabel") && (
                  <a href="#partner-form" className={buttonClasses("light", "lg")}>
                    {data.text("buttonLabel")}
                  </a>
                )}
              </PageHero>
            );
          case "benefits":
            return (
              <section key={s.key} className="section-y">
                <div className="container-page">
                  <h2 className="type-display-l max-w-[18ch]">{data.text("title")}</h2>
                  <ul className="stack-head grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                    {data.list<Item>("items").map((b) => (
                      <li key={b.title} className="border-t border-line pt-5">
                        <h3 className="font-display text-[1.5rem] leading-snug font-medium">{b.title}</h3>
                        <p className="mt-2 leading-relaxed text-ink-soft">{b.body}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            );
          case "process": {
            const image = data.photo("image");
            const criteria = data.list<string>("criteria");
            return (
              <section key={s.key} id="how-it-works" className="section-y scroll-mt-24 bg-sand">
                <div className="container-page grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-16">
                  <div>
                    <h2 className="type-display-l">{data.text("title")}</h2>
                    <ol className="mt-7">
                      {data.list<Item>("steps").map((step, i) => (
                        <li key={step.title} className="grid grid-cols-[2.5rem_1fr] gap-3 border-t border-ink/15 py-4.5 last:border-b">
                          <span className="font-display text-[1.75rem] leading-none font-medium text-gold-deep lining-nums">{i + 1}</span>
                          <div>
                            <h3 className="font-sans text-[1.0625rem] font-semibold">{step.title}</h3>
                            <p className="mt-1.5 leading-relaxed text-ink-soft">{step.body}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    {image && <RevealImage photo={image} sizes="(min-width: 1024px) 45vw, 100vw" className="aspect-[4/3] w-full" />}
                    {criteria.length > 0 && (
                      <>
                        <h3 className="mt-7 font-display text-[1.5rem] font-medium">{data.text("criteriaTitle")}</h3>
                        <ul className="mt-3 grid gap-x-8 gap-y-2 text-[0.9375rem] text-ink-soft sm:grid-cols-2">
                          {criteria.map((item) => (
                            <li key={item} className="relative pl-6 before:absolute before:top-[0.7em] before:left-0 before:h-px before:w-3 before:bg-brass">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </div>
              </section>
            );
          }
          case "form": {
            const chips = data.list<string>("chips").length ? data.list<string>("chips") : FORM_DEFAULTS.chips;
            const offer = data.text("offer");
            return (
              <section key={s.key} id="partner-form" className="scroll-mt-20 bg-sand">
                <div className="bg-sand-deep">
                  <div className="container-page max-w-4xl py-10 sm:py-14">
                    <p className="text-[0.75rem] font-semibold tracking-[0.16em] text-gold-deep uppercase">{data.text("eyebrow", "For villa, farmstay & homestay owners")}</p>
                    <h2 className="type-display-l mt-3">{data.text("title", "List your property with Social Stays")}</h2>
                    <p className="type-lead mt-3 max-w-2xl text-ink-soft">{data.text("intro", FORM_DEFAULTS.intro)}</p>
                    {(chips.length > 0 || offer) && (
                      <ul className="mt-6 flex flex-wrap gap-2">
                        {chips.map((chip) => (
                          <li key={chip} className="rounded-full border border-line bg-white px-3.5 py-1.5 text-[0.8125rem]">
                            {chip}
                          </li>
                        ))}
                        {offer && <li className="rounded-full bg-ink px-3.5 py-1.5 text-[0.8125rem] font-semibold text-white">{offer}</li>}
                      </ul>
                    )}
                  </div>
                </div>
                <div className="container-page max-w-4xl pt-6 pb-14 sm:pt-8 sm:pb-20">
                  {c.ownerForm ? (
                    <OwnerForm form={c.ownerForm} termsHref="/policies/partner-terms" whatsappDisplay={formatWhatsApp(c.settings.contact.whatsappNumber)} />
                  ) : (
                    <div className="rounded-[16px] border border-line bg-white p-6 sm:p-8">
                      <p className="leading-relaxed text-ink-soft">Tell us about your property on WhatsApp and our partner team will get back to you within 24 hours.</p>
                      <WhatsAppLink placement="owners_page" className={buttonClasses("primary", "md", "mt-5")}>
                        Message us on WhatsApp
                      </WhatsAppLink>
                    </div>
                  )}
                </div>
              </section>
            );
          }
          default:
            return <Fragment key={s.key} />;
        }
      })}
    </>
  );
}
