# Restaurant billing updates

## New features in this build
- Low-stock alerts: stock is deducted when an order is sent to kitchen. Default menu stock is 80 and the alert threshold is 5; kitchen and manager alerts trigger when stock drops below 5. For example, ordering 70 dosa from 80 remaining triggers a kitchen and manager notification at 10 remaining.
- Click a low-stock notification to open the dedicated Stock Alerts screen. Kitchen/manager can update stock there.
- Menu search highlights the matching text while typing, including a one-character search.
- Menu items support an uploaded food image (choose a file; no image URL required).
- Each menu item has its own GST percentage. GST is copied to the order line and calculated automatically for the bill.
- The user role is now Admin instead of Staff. The accounts migration converts existing Staff role records to Admin.
- Managers and owners can reset a team member's password from the user management page.
- Username input strips all spaces while typing, with server-side whitespace removal too.

## Apply updates
From `backend/`:

```bash
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

The new migrations are `accounts.0002_admin_role` and `restaurant.0005_menuitem_stock_gst_imagefile_orderitem_gst`.

Food images are stored under `backend/media/menu/` in local development. Back up the media directory together with the database.


## Reliability fixes in this build
- Manager logout is available in the top bar and sidebar; sidebar scroll no longer clips the logout control.
- Menu create/edit endpoints explicitly accept JSON and multipart image uploads.
- Waiter and kitchen menu quantities refresh every 5 seconds and show remaining stock.
- Stock reservations lock the MySQL menu row inside the order transaction to prevent concurrent orders from overselling.
- Low-stock and sold-out notifications are sent to the relevant roles.
- A dish with zero stock cannot be marked available until stock is replenished.
- SQLite configuration has been removed; MySQL is the only configured database.
