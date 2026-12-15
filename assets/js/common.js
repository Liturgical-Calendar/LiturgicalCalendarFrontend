String.prototype.formatUnicorn = String.prototype.formatUnicorn ||
function () {
    "use strict";
    var str = this.toString();
    if (arguments.length) {
        let t = typeof arguments[0];
        let args = ("string" === t || "number" === t) ?
            Array.prototype.slice.call(arguments)
            : arguments[0];

        for (const key in args) {
            str = str.replace(new RegExp("\\{" + key + "\\}", "gi"), args[key]);
        }
    }

    return str;
};

Object.filter = (obj, predicate) =>
    Object.keys(obj)
      .filter( key => predicate(obj[key]) )
      .reduce( (res, key) => (res[key] = obj[key], res), {} );

// The language, notifications and profile dropdowns stay in the top bar on mobile.
// Close the hamburger menu when one opens, or the menu would cover the dropdown.
document.addEventListener('show.bs.dropdown', event => {
    if (!event.target.closest('.navbar-nav-persistent')) {
        return;
    }
    const navbarContent = document.getElementById('navbarContent');
    if (!navbarContent) {
        return;
    }
    const hideNavbar = () => bootstrap.Collapse.getOrCreateInstance(navbarContent, { toggle: false }).hide();
    if (navbarContent.classList.contains('show')) {
        hideNavbar();
        return;
    }
    // Still opening: Bootstrap ignores hide() mid-transition, so close it once it has opened.
    // 'collapsing' is set while closing too; the toggler's aria-expanded tells the two apart.
    const toggler = document.querySelector('[data-bs-target="#navbarContent"]');
    if (navbarContent.classList.contains('collapsing') && toggler?.getAttribute('aria-expanded') === 'true') {
        navbarContent.addEventListener('shown.bs.collapse', () => {
            // Only if a top-bar dropdown is still open by then
            if (document.querySelector('.navbar-nav-persistent .dropdown-menu.show')) {
                hideNavbar();
            }
        }, { once: true });
    }
});

$(document).on('click', '.sidebarToggle', event => {
    event.preventDefault();
    // Only toggle icon direction for buttons with angle icons (sidebar bottom button)
    // Leave the fa-table-columns icon (topnav button) unchanged
    const isCollapsed = document.body.classList.contains('sb-sidenav-collapsed');
    $('.sidebarToggle i.fa-angle-left, .sidebarToggle i.fa-angle-right')
        .removeClass(isCollapsed ? 'fa-angle-right' : 'fa-angle-left')
        .addClass(isCollapsed ? 'fa-angle-left' : 'fa-angle-right');
    document.body.classList.toggle('sb-sidenav-collapsed');
});
