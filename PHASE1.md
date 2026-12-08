# Phase 1: Waiter + Kitchen

## Run (backend)
    cd backend
    pip install -r requirements.txt
    python manage.py migrate            # applies 0002_phase1_floor_kitchen
    python manage.py seed_menu          # adds stations, prep times, sizes, add-ons to the menu
    python manage.py seed_tables        # creates the floor (TABLE_COUNT, default 10)
    python manage.py test restaurant    # old + new tests
    python manage.py runserver

## Run (frontend)
    cd frontend && npm install && npm run dev

## What is new
Waiter : live floor (available / occupied / billing pending / reserved / cleaning), transfer, combine/split tables,
         reserve, dine-in / takeaway / delivery, sizes + add-ons + item notes, save draft, add items to a running order,
         serve item by item, request bill, order timeline + history.
Kitchen: live tickets (accept / start / ready), per-station view, per-item status, prep-time monitor vs target,
         ticket details with print KOT, hold / resume, cancel with reason, menu availability.
Both   : notification bell (new order, ready, bill request, unavailable dish, transfer, hold).
Cashier: bills with "bill requested" float to the top; paying a bill marks the table "cleaning".

## New API
GET tables/ · POST tables/<n>/status/ · GET/DELETE orders/<id>/ · POST orders/<id>/{send,transfer,combine,request-bill,serve,hold,cancel}/
POST orders/<id>/items/<line>/status/ · GET kitchen/prep-times/ · POST menu/<id>/availability/ · GET/POST notifications/
