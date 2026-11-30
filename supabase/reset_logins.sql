-- Removes the half-finished staff logins from the first setup attempt so it can run again cleanly.
-- Only touches the app's staff logins (…@staff.tinylaundries.com); their staff rows and PIN data go with them.
delete from auth.users where email like '%@staff.tinylaundries.com';
select count(*) as staff_left from staff;
