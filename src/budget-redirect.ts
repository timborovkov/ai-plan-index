const target = new URL("../plans/", location.href);
target.search = location.search;
target.searchParams.set("view", "workloads");
location.replace(target);
