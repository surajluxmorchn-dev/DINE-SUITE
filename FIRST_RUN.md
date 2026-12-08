# First run

    cd backend
    python manage.py migrate
    python manage.py runserver

Open the login page. While no owner exists it shows **Create Owner Account**. Fill the form and log in.
After the first owner exists the button disappears and the API refuses a second owner.
Managers use "Create Account" and the owner approves them under Manage Users.

Optional demo data (menu, tables, stock, staff, 30 days of sales):

    python manage.py seed_demo      # logins: owner/Owner@123, manager/Manager@123, cashier/Cashier@123 ...
