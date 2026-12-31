"use client";
import React, { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { useSidebar } from "../context/SidebarContext";
import {
  BoltIcon,
  ChevronDownIcon,
  GridIcon,
  HorizontaLDots,
  ListIcon,
  PlugInIcon,
  WarehouseIcon,
} from "../icons/index";

/**
 * A rail entry, named by its message key rather than by its words.
 *
 * `key` indexes `admin.nav.*` for the label and `counts` for the figure. It has
 * to be the same string for both: keying the counts by the English label meant
 * the figure beside "Requests" vanished the moment the rail was translated.
 */
type NavItem = {
  key: string;
  icon: React.ReactNode;
  path?: string;
  subItems?: { key: string; path: string }[];
};

type GroupKey = "reading" | "fleet" | "rentals" | "service" | "admin";

/**
 * The rail, grouped by the question each group answers.
 *
 * Reading is what happened and what is about to; Fleet is the machines;
 * Rentals is the trade moving through; Service is the business around it. The
 * grouping is the owner's day, not the schema.
 */
const navGroups: { key: GroupKey; items: NavItem[] }[] = [
  {
    key: "reading",
    items: [
      {
        icon: <GridIcon />,
        key: "dashboard",
        subItems: [
          { key: "dashboardFleet", path: "/dashboard" },
          { key: "dashboardDemand", path: "/dashboard/demand" },
          { key: "dashboardRevenue", path: "/dashboard/revenue" },
        ],
      },
    ],
  },
  {
    key: "fleet",
    items: [
      {
        icon: <BoltIcon />,
        key: "vehicles",
        subItems: [
          { key: "fleetConsole", path: "/fleet/map" },
          { key: "allVehicles", path: "/fleet" },
          { key: "vehicleTypes", path: "/fleet/types" },
          { key: "maintenance", path: "/fleet/maintenance" },
        ],
      },
    ],
  },
  {
    key: "rentals",
    items: [
      {
        icon: <ListIcon />,
        key: "rentals",
        subItems: [
          { key: "requests", path: "/rentals/requests" },
          { key: "onTheRoad", path: "/rentals/out" },
          { key: "overdue", path: "/rentals/overdue" },
          { key: "allRentals", path: "/rentals" },
        ],
      },
    ],
  },
  {
    key: "service",
    items: [
      {
        icon: <WarehouseIcon />,
        key: "stations",
        subItems: [
          { key: "stations", path: "/stations" },
          { key: "rates", path: "/rates" },
          { key: "jobs", path: "/jobs" },
          { key: "partners", path: "/partners" },
        ],
      },
    ],
  },
  {
    key: "admin",
    items: [
      {
        icon: <PlugInIcon />,
        key: "account",
        subItems: [
          { key: "people", path: "/people" },
          { key: "subscription", path: "/subscription" },
        ],
      },
    ],
  },
];

type Counts = Partial<Record<string, number>>;

/**
 * The figures the rail shows: work waiting, not totals.
 *
 * A count beside "Requests" is a queue somebody has to clear; a count beside
 * "All vehicles" would be the size of the fleet, which nobody needs reminding
 * of forty times a day. So only the three that mean "do something" are read,
 * and a figure that cannot be fetched is simply absent — never a zero, which
 * would read as "nothing to do".
 */
async function readCounts(): Promise<Counts> {
  const out: Counts = {};

  const reads: { key: string; url: string }[] = [
    { key: "requests", url: "/api/v1/rentals?status=requested" },
    { key: "overdue", url: "/api/v1/rentals?overdue=1" },
    { key: "jobs", url: "/api/v1/jobs?status=unassigned" },
  ];

  await Promise.allSettled(
    reads.map(async (read) => {
      const response = await fetch(read.url);
      if (!response.ok) return;
      const body = (await response.json()) as { data?: unknown[] };
      if (Array.isArray(body.data) && body.data.length > 0) {
        out[read.key] = body.data.length;
      }
    }),
  );

  return out;
}

/**
 * The product mark: a wheel with a tracked position on its rim.
 *
 * Drawn rather than set, because a letterform in a box is a placeholder and an
 * emoji is not an icon system. One stroke weight, matching the nav icons.
 */
function AscendryMark() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand-500 text-white shadow-[0_2px_6px_0_rgba(90,95,224,0.35)]">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="1.9" fill="currentColor" />
        <path d="M12 4.5V7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M18.5 15.5 16.2 14.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M5.5 15.5 7.8 14.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  );
}

const AppSidebar: React.FC = () => {
  const { isExpanded, isMobileOpen, isHovered, setIsHovered } = useSidebar();
  const tNav = useTranslations("nav");
  const tItem = useTranslations("admin.nav");
  const pathname = usePathname();
  const open = isExpanded || isHovered || isMobileOpen;
  const [counts, setCounts] = useState<Counts>({});

  useEffect(() => {
    let alive = true;
    readCounts()
      .then((c) => alive && setCounts(c))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const [openSubmenu, setOpenSubmenu] = useState<{
    type: GroupKey;
    index: number;
  } | null>(null);
  const [subMenuHeight, setSubMenuHeight] = useState<Record<string, number>>({});
  const subMenuRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const isActive = useCallback((path: string) => path === pathname, [pathname]);

  useEffect(() => {
    let submenuMatched = false;
    navGroups.forEach((group) => {
      group.items.forEach((nav, index) => {
        nav.subItems?.forEach((subItem) => {
          if (isActive(subItem.path)) {
            setOpenSubmenu({ type: group.key, index });
            submenuMatched = true;
          }
        });
      });
    });
    if (!submenuMatched) {
      setOpenSubmenu(null);
    }
  }, [pathname, isActive]);

  useEffect(() => {
    if (openSubmenu !== null) {
      const key = `${openSubmenu.type}-${openSubmenu.index}`;
      if (subMenuRefs.current[key]) {
        setSubMenuHeight((prev) => ({
          ...prev,
          [key]: subMenuRefs.current[key]?.scrollHeight || 0,
        }));
      }
    }
  }, [openSubmenu]);

  const handleSubmenuToggle = (index: number, menuType: GroupKey) => {
    setOpenSubmenu((prev) =>
      prev && prev.type === menuType && prev.index === index
        ? null
        : { type: menuType, index }
    );
  };

  const renderMenuItems = (items: NavItem[], menuType: GroupKey) => (
    <ul className="flex flex-col gap-0.5">
      {items.map((nav, index) => {
        const submenuOpen =
          openSubmenu?.type === menuType && openSubmenu?.index === index;
        const subActive = nav.subItems?.some((s) => isActive(s.path)) ?? false;
        return (
          <li key={nav.key}>
            {nav.subItems ? (
              <button
                onClick={() => handleSubmenuToggle(index, menuType)}
                aria-expanded={submenuOpen}
                className={`menu-item group ${
                  subActive ? "menu-item-active" : "menu-item-inactive"
                } cursor-pointer ${open ? "lg:justify-start" : "lg:justify-center"}`}
              >
                <span
                  className={
                    subActive ? "menu-item-icon-active" : "menu-item-icon-inactive"
                  }
                >
                  {nav.icon}
                </span>
                {open && <span className="truncate">{tItem(nav.key)}</span>}
                {open && typeof counts[nav.key] === "number" && (
                  <span
                    className={`ml-auto mr-1 font-mono text-[11px] tabular ${
                      subActive ? "text-white" : "text-gray-400"
                    }`}
                  >
                    {counts[nav.key]}
                  </span>
                )}
                {open && (
                  <ChevronDownIcon
                    className={`${
                      typeof counts[nav.key] === "number" ? "" : "ml-auto"
                    } h-4 w-4 shrink-0 transition-transform duration-200 ${
                      submenuOpen ? "rotate-180" : ""
                    } ${subActive ? "text-white" : "text-gray-400"}`}
                  />
                )}
              </button>
            ) : (
              nav.path && (
                <Link
                  href={nav.path}
                  aria-current={isActive(nav.path) ? "page" : undefined}
                  className={`menu-item group ${
                    isActive(nav.path) ? "menu-item-active" : "menu-item-inactive"
                  } ${open ? "lg:justify-start" : "lg:justify-center"}`}
                >
                  <span
                    className={
                      isActive(nav.path)
                        ? "menu-item-icon-active"
                        : "menu-item-icon-inactive"
                    }
                  >
                    {nav.icon}
                  </span>
                  {open && <span className="truncate">{tItem(nav.key)}</span>}
                  {open && typeof counts[nav.key] === "number" && (
                    <span
                      className={`ml-auto font-mono text-[11px] tabular ${
                        isActive(nav.path) ? "text-white" : "text-gray-400"
                      }`}
                    >
                      {counts[nav.key]}
                    </span>
                  )}
                </Link>
              )
            )}
            {nav.subItems && open && (
              <div
                ref={(el) => {
                  subMenuRefs.current[`${menuType}-${index}`] = el;
                }}
                className="overflow-hidden transition-all duration-300"
                style={{
                  height: submenuOpen
                    ? `${subMenuHeight[`${menuType}-${index}`]}px`
                    : "0px",
                }}
              >
                <ul className="mt-0.5 ml-9 space-y-0.5 border-l border-white/10 pl-3">
                  {nav.subItems.map((subItem) => (
                    <li key={subItem.key}>
                      <Link
                        href={subItem.path}
                        aria-current={isActive(subItem.path) ? "page" : undefined}
                        className={`menu-dropdown-item ${
                          isActive(subItem.path)
                            ? "menu-dropdown-item-active"
                            : "menu-dropdown-item-inactive"
                        }`}
                      >
                        <span className="truncate">{tItem(subItem.key)}</span>
                        {typeof counts[subItem.key] === "number" && (
                          <span
                            className={`ml-auto font-mono text-[11px] tabular ${
                              isActive(subItem.path)
                                ? "text-orange-200"
                                : "text-gray-400"
                            }`}
                          >
                            {counts[subItem.key]}
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <aside
      className={`fixed top-0 left-0 z-50 mt-16 flex h-screen flex-col border-r border-gray-200 bg-white px-4 text-gray-600 transition-all duration-300 ease-in-out lg:mt-0 dark:border-gray-800 dark:bg-gray-dark dark:text-gray-400
        ${isExpanded || isMobileOpen ? "w-[272px]" : isHovered ? "w-[272px]" : "w-[84px]"}
        ${isMobileOpen ? "translate-x-0" : "-translate-x-full"}
        lg:translate-x-0`}
      onMouseEnter={() => !isExpanded && setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className={`py-6 ${open ? "" : "lg:flex lg:justify-center"}`}>
        <Link href="/" className="block">
          {open ? (
            <span className="flex items-center gap-2.5">
              <AscendryMark />
              <span className="text-[20px] leading-none font-bold tracking-tight text-gray-900 dark:text-gray-100">
                Ascendry
              </span>
            </span>
          ) : (
            <span className="flex justify-center">
              <AscendryMark />
            </span>
          )}
        </Link>
      </div>
      <nav className="no-scrollbar flex flex-col gap-5 overflow-y-auto pb-8">
        {navGroups.map((group) => (
          <div key={group.key}>
            <h2
              className={`mb-1.5 flex px-3 text-[12.5px] font-medium text-gray-400 dark:text-gray-500 ${
                open ? "justify-start" : "lg:justify-center"
              }`}
            >
              {open ? tNav(group.key) : <HorizontaLDots />}
            </h2>
            {renderMenuItems(group.items, group.key)}
          </div>
        ))}
      </nav>
    </aside>
  );
};

export default AppSidebar;
