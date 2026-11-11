document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[data-confirm]').forEach(function (el) {
        el.addEventListener('click', function (e) {
            if (!confirm(el.dataset.confirm)) e.preventDefault();
        });
    });
    document.querySelectorAll('[data-search-table]').forEach(function (input) {
        input.addEventListener('input', function () {
            const value = input.value.toLowerCase();
            const table = document.querySelector(input.dataset.searchTable);
            if (!table) return;
            table.querySelectorAll('tbody tr').forEach(function (row) {
                row.style.display = row.textContent.toLowerCase().includes(value) ? '' : 'none';
            });
        });
    });
});
