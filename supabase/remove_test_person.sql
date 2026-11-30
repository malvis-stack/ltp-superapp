-- Removes the TEST PERSON login made while testing Settings → Staff (it is already resigned and off the login screen).
delete from auth.users where id = '40c45a19-d7df-4260-a134-911a400bdb9c';
delete from edit_history where after->>'outlet' = 'TEST' or before->>'outlet' = 'TEST';
select count(*) as staff_now from staff;
