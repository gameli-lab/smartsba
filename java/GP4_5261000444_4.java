// Q4. Sum of Digits & Reverse (While loop)
// Write a program that accepts an integer and:
// Prints the sum of its digits
// Prints the number in reverse
// E.g., input 1234 → sum 10, reverse 4321.
// Ask the user if they want to continue and take action based on their input.

import java.util.Scanner;

public class GP4_5261000444_4 {
    public static void main(String[] args) {
        Scanner input = new Scanner(System.in);
        // System.out.println("Enter a number to find the Sum of the digits it's reverse");
        // int num = input.nextInt(), orig = num, sum = 0, rev = 0, digit = 0, numb;
        boolean action = true;
        while(action){
            System.out.println("Enter a number to find the Sum of the digits it's reverse");
            int num = input.nextInt(), orig = num, sum = 0, rev = 0, digit = 0, numb;
            while(num > 0){
                digit = num%10;
                rev = rev * 10 + digit;
                sum += digit;
                num /= 10;
            }
            System.out.println("The sum of the digits of "+orig+" is "+sum);
            System.out.println("The reverse of the digits of "+orig+" is "+rev);
            System.out.println("============================================");
            System.out.println("Enter 1 to continue or 0 to exit.");
            numb = input.nextInt();
            if(numb == 0){
                action = false;
            }

        }
        input.close();
    }
}