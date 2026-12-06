import { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/checkout", "/manager"],
    },
    sitemap: "https://sanglogium.com/sitemap.xml",
  };
}
