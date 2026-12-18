// Q3. Leap Year Checker (Nested If)
// A year is a leap year if it is divisible by 4, but not by 100 — unless it is divisible by 400. Write a program that accepts a year and prints whether it is a leap year. 
// Ask the user if they want to continue and take action based on their input.

import java.util.Scanner;

public class GP4_5261000481_3 {
    public static void main(String[] args){
        Scanner input = new Scanner(System.in);
        boolean action = true;
        while(action){
            System.out.print("Enter year: ");
            int year =  input.nextInt();
            if((year % 4 == 0) && (year % 100 !=0) ){
                System.out.println("The year "+year+" is a leap year");
            }else if ((year % 4 == 0) && (year % 100 ==0) && (year % 400 == 0)){
                System.out.println("The year "+year+" is a leap year");
            }else{
                System.out.println("The year "+year+" is not a leap year");
            }
            System.out.println("Press 1 to continue or 2 to exit.");
            int useraction = input.nextInt();
            if(useraction == 2){
                action = false;
                }
            }
            input.close();
        }
    }