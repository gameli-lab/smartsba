// Q9. Palindrome & Armstrong Check (Mixed)
// Write a program that accepts an integer and checks whether it is:
// A palindrome (reads the same forwards and backwards, e.g., 121)
// An Armstrong number (sum of digits each raised to the power of the number of digits equals the number, e.g., 153 = 1³ + 5³ + 3³)
// Print the result for both checks.

import java.util.Scanner;


public class GP4_5261000481_9 {
    public static void main(String[] args) {
        Scanner input = new Scanner(System.in);
        System.out.print("Enter a number: ");
        int num = input.nextInt();
        int orig = num, sum = 0, rev = 0, digit = 0;
        int armstrongSum = 0;
        int numDigits = String.valueOf(num).length();

        // Check for palindrome
        while (num > 0) {
            digit = num % 10;
            rev = rev * 10 + digit;
            sum += digit;
            num /= 10;
        }

        if (orig == rev) {
            System.out.println(orig + " is a palindrome.");
        } else {
            System.out.println(orig + " is not a palindrome.");
        }

        // Check for Armstrong number
        num = orig; // Reset num to original value
        while (num > 0) {
            digit = num % 10;
            armstrongSum += Math.pow(digit, numDigits);
            num /= 10;
        }

        if (armstrongSum == orig) {
            System.out.println(orig + " is an Armstrong number.");
        } else {
            System.out.println(orig + " is not an Armstrong number.");
        }

        input.close();
    }
}